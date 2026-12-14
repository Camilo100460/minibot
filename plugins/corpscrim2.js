/*
 * ===================== SCRIM FREE FIRE — TEAM 2 (v1.5.1) =====================
 * NOVEDADES v1.5.1
 *  - Plantilla GANAMOS calibrada: logo dentro del círculo y 4 nombres en los 4 recuadros
 *    (izq-arriba, der-arriba, izq-abajo, der-abajo). Los nombres largos se achican solos.
 *
 * NOVEDADES v1.5
 *  - CLAVE de 4 números: .iniciarscrim2 genera una clave (te llega por privado).
 *  - GRUPO DE LOGOS: ahí se inicia el scrim y TODOS pueden usar .scrim2 (registrar logo).
 *  - GRUPO DE RESULTADOS: ahí se usan los demás comandos con la clave, ej:
 *        .puntos2 1234        (y debajo las líneas)
 *        .tabla2 1234
 *        .ganamos2 1234 Camilo/Valentina/Carlos/Rafael
 *        .campeona2 1234
 *    Los resultados se guardan en el scrim del grupo de logos (misma clave = mismo scrim).
 *  - Los comandos de resultados NO funcionan en el grupo de logos.
 *  - .ganamos2 pone el logo del campeón y los 4 nombres de integrantes sobre las líneas azules.
 *  - Captions con el estilo "⸻- 🦩 RESULTADO FINAL -⸻" y .campeona2 para enviar las plantillas finales.
 *
 * PERMISOS:
 *   - .scrim2 (registrar equipo + logo) lo puede usar CUALQUIER integrante del grupo de logos.
 *   - TODOS los demás comandos solo los owners y los de global.scrimUsers2 (o scrimUsers).
 *
 * COMANDOS
 *   Grupo de LOGOS:
 *     .iniciarscrim2 <salas>      inicia el scrim y genera la clave
 *     .scrim2 Nombre + logo       registra equipo (o actualiza su logo) — LIBRE PARA TODOS
 *     .quitarequipo2 <nombre>     quita un equipo antes de empezar
 *     .clave2                     te reenvía la clave por privado
 *     .equipos2  .participantes2  .finscrim2  .scrimversion2  .menuscrim2
 *   Grupo de RESULTADOS (siempre con la clave después del comando):
 *     .lista2 <clave>  .puntos2 <clave>  .cerrarsala2 <clave>  .borrarsala2 <clave> [n | todas]
 *     .tabla2 <clave>  .ganadores2 <clave>  .ganamos2 <clave> [Nom1/Nom2/Nom3/Nom4 | guia]
 *     .mapas2 <clave>  .sorteosalas2 <clave> <n>  .enviartodo2 <clave>  .campeona2 <clave>
 * ===========================================================================
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from '../lib/sharp.js'

const servidorWebAnterior = global.__scrim2WebServer
if (servidorWebAnterior) {
  delete global.__scrim2WebServer
  servidorWebAnterior.closeAllConnections?.()
  servidorWebAnterior.close(error => {
    if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') {
      console.error('[scrim2] No se pudo cerrar el servidor web anterior:', error)
    }
  })
}

// ---------- Versión ----------
const SCRIM_VERSION = '1.7.0-team2'
const SCRIM_FECHA = '2026-10-22'

// ---------- Comandos (sufijo para no chocar con el otro plugin) ----------
const SUFIJO = '2'
const BASES = ['iniciarscrim', 'scrim', 'quitarequipo', 'puntos', 'cerrarsala', 'borrarsala', 'tabla', 'equipos', 'participantes', 'ganadores', 'finscrim', 'scrimversion', 'ganamos', 'sorteosalas', 'mapas', 'lista', 'listapuntos', 'menuscrim', 'scrimmenu', 'enviartodo', 'campeona', 'clave']
const cmd = base => base + SUFIJO      // nombre del comando sin punto
const c = base => '.' + cmd(base)       // para mostrar en mensajes
const baseDe = Object.fromEntries(BASES.map(b => [cmd(b), b]))
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Comandos que SOLO se usan en el grupo de resultados, con la clave
const RESULTADOS = new Set(['puntos', 'cerrarsala', 'borrarsala', 'tabla', 'ganadores', 'ganamos', 'mapas', 'enviartodo', 'campeona', 'lista', 'listapuntos', 'sorteosalas'])

// ---------- Rutas ----------
const DATA_DIR = './scrim-data-team2'
const LOGO_DIR = path.join(DATA_DIR, 'logos')
const CLAVES_FILE = path.join(DATA_DIR, 'claves.json')

// CARPETA_PLANTILLAS = '.' es la raíz del bot.
const CARPETA_PLANTILLAS = '.'
const PLANTILLAS = {
  participantes: 'participantes_aurora.jpeg',
  ganadores: 'Ganamos_aurora.jpeg', // ⚠️ es el mismo archivo que "ganamos": cámbialo por tu plantilla de podio si tienes otra
  tabla: 'tabla_aurora.jpeg',
  ganamos: 'ganador.jpeg',
  mapas: 'mapas_aurora.jpeg'
}

const rutaPlantilla = tipo => path.resolve(CARPETA_PLANTILLAS, PLANTILLAS[tipo])

function buscarPlantilla(tipo) {
  const ruta = rutaPlantilla(tipo)
  if (fs.existsSync(ruta)) return ruta
  console.log(`[scrim2] no encontré la plantilla "${tipo}". La busqué en: ${ruta}`)
  return null
}
const plantillaParticipantes = () => buscarPlantilla('participantes')
const plantillaGanadores = () => buscarPlantilla('ganadores')
const plantillaTabla = () => buscarPlantilla('tabla')
const plantillaGanamos = () => buscarPlantilla('ganamos')
const plantillaMapas = () => buscarPlantilla('mapas')
fs.mkdirSync(LOGO_DIR, { recursive: true })

// ---------- Claves (clave de 4 números -> grupo de logos donde vive el scrim) ----------
function leerClaves() {
  try { return JSON.parse(fs.readFileSync(CLAVES_FILE, 'utf8')) } catch { return {} }
}
function nuevaClave(group) {
  const claves = leerClaves()
  for (const [k, v] of Object.entries(claves)) if (v === group) delete claves[k] // una sola clave por grupo
  let clave
  do { clave = String(crypto.randomInt(1000, 10000)) } while (claves[clave])
  claves[clave] = group
  fs.writeFileSync(CLAVES_FILE, JSON.stringify(claves, null, 2))
  return clave
}

// ---------- Puntos (ajústalos a tu reglamento) ----------
const PUNTOS_PUESTO = { 1: 12, 2: 9, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1 }
const PUNTOS_KILL = 1
const MAX_EQUIPOS = 12
const calcPuntos = (puesto, kills) => (PUNTOS_PUESTO[puesto] || 0) + kills * PUNTOS_KILL

// ---------- Posiciones medidas sobre las plantillas (se escalan solas) ----------
// Todas las coordenadas están sobre un ancho de 1599 px y se escalan al tamaño real de la imagen.
const BASE_ANCHO = 1599

// PARTICIPANTES: 12 círculos en filas de 4-3-2-3 (orden de registro, de arriba a abajo)
const BASE_PARTICIPANTES = BASE_ANCHO
const CENTROS_X = [
  { x: 279, y: 710 }, { x: 613, y: 710 }, { x: 947, y: 710 }, { x: 1285, y: 710 },
  { x: 447, y: 1000 }, { x: 785, y: 1000 }, { x: 1113, y: 1000 },
  { x: 613, y: 1290 }, { x: 942, y: 1290 },
  { x: 447, y: 1580 }, { x: 770, y: 1580 }, { x: 1113, y: 1580 }
]
const TAM_LOGO = 252

// ---------- Persistencia por grupo ----------
const keyOf = value => String(value).replace(/[^\w-]/g, '_')
const stateFile = group => path.join(DATA_DIR, `${keyOf(group)}.json`)
const estadoVacio = () => ({ activo: false, salaActual: 1, totalSalas: 6, equipos: {}, resultados: {}, clave: null, integrantes: [] })
function load(group) {
  try { return { ...estadoVacio(), ...JSON.parse(fs.readFileSync(stateFile(group), 'utf8')) } } catch {
    return estadoVacio()
  }
}
const save = (group, state) => fs.writeFileSync(stateFile(group), JSON.stringify(state, null, 2))

function borrarLogosGrupo(group) {
  const prefijo = `${keyOf(group)}_`
  try {
    for (const f of fs.readdirSync(LOGO_DIR)) {
      if (f.startsWith(prefijo)) { try { fs.unlinkSync(path.join(LOGO_DIR, f)) } catch {} }
    }
  } catch {}
}

// ---------- Cola (una sola: dos grupos pueden tocar el mismo scrim, así no se pisan) ----------
const colas = new Map()
function enCola(key, fn) {
  const previa = colas.get(key) || Promise.resolve()
  const actual = previa.catch(() => {}).then(fn)
  colas.set(key, actual)
  actual.catch(() => {}).finally(() => { if (colas.get(key) === actual) colas.delete(key) })
  return actual
}

// ---------- Utilidades ----------
const teamKey = nombre => 't' + crypto.createHash('md5')
  .update(String(nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim())
  .digest('hex').slice(0, 10)

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}
const fit = (name, max = 18) => {
  const v = String(name || '').trim()
  return escapeXml(v.length > max ? `${v.slice(0, max - 1)}…` : v)
}

// Texto en negrita unicode (𝗠𝗞𝗘 𝗙𝗘𝗠)
const negrita = s => [...String(s)].map(ch => {
  const k = ch.charCodeAt(0)
  if (k >= 65 && k <= 90) return String.fromCodePoint(0x1D5D4 + k - 65)
  if (k >= 97 && k <= 122) return String.fromCodePoint(0x1D5EE + k - 97)
  if (k >= 48 && k <= 57) return String.fromCodePoint(0x1D7EC + k - 48)
  return ch
}).join('')

const EXT_IMAGEN = /\.(jpe?g|png|webp|gif|bmp|tiff?|avif|heic|heif)$/i

function contenidoAdjunto(q) {
  const msg = q.msg || q
  return [
    msg.message?.documentWithCaptionMessage?.message?.documentMessage,
    msg.documentWithCaptionMessage?.message?.documentMessage,
    q.message?.documentWithCaptionMessage?.message?.documentMessage,
    msg.message?.documentMessage,
    msg.documentMessage,
    q.message?.documentMessage,
    msg
  ].find(Boolean)
}

function infoAdjunto(q) {
  const media = contenidoAdjunto(q)
  return {
    mime: String(media.mimetype || q.mediaType || '').toLowerCase(),
    nombre: String(media.fileName || media.title || '')
  }
}

// Texto (caption) del adjunto sin el comando: sirve para sacar el nombre del equipo
function captionAdjunto(m) {
  const media = contenidoAdjunto(m)
  const re = new RegExp(`^\\s*[.!#/]?${escapeRe(cmd('scrim'))}\\s*`, 'i')
  return String(media.caption || m.text || '').replace(re, '').trim()
}

function paquetesBaileys() {
  const lista = ['@whiskeysockets/baileys', 'baileys', '@adiwajshing/baileys']
  try {
    const pj = JSON.parse(fs.readFileSync('./package.json', 'utf8'))
    const deps = { ...pj.dependencies, ...pj.devDependencies }
    for (const [nombre, version] of Object.entries(deps)) {
      if (/baileys/i.test(nombre) || /baileys/i.test(String(version))) lista.unshift(nombre)
    }
  } catch {}
  return [...new Set(lista)]
}

async function descargarContenido(media, tipo) {
  for (const pkg of paquetesBaileys()) {
    try {
      const mod = await import(pkg)
      const fn = mod.downloadContentFromMessage || mod.default?.downloadContentFromMessage
      if (!fn) continue
      const stream = await fn(media, tipo)
      const chunks = []
      for await (const chunk of stream) chunks.push(chunk)
      const buf = Buffer.concat(chunks)
      if (buf.length) return buf
    } catch (e) {
      if (!/Cannot find (package|module)/i.test(String(e?.message))) console.log(`[scrim2] descarga con ${pkg} falló:`, e?.message)
    }
  }
  return null
}

async function getImage(conn, m) {
  let found = false
  for (const q of [m, m.quoted]) {
    if (!q) continue
    const { mime, nombre } = infoAdjunto(q)
    if (!mime.startsWith('image/') && !EXT_IMAGEN.test(nombre)) continue
    found = true
    let buffer = null
    const media = contenidoAdjunto(q)
    const tipo = media.fileName || /document/i.test(String(q.mtype || '')) ? 'document' : 'image'
    console.log('[scrim2] adjunto detectado:', { mtype: q.mtype, mime, nombre, tipo, mediaKey: Boolean(media.mediaKey), url: Boolean(media.url || media.directPath) })
    const intentos = [
      () => q.download?.(),
      () => conn.downloadMediaMessage?.(q),
      () => descargarContenido(media, tipo),
      () => conn.downloadMediaMessage?.({ message: { documentMessage: media } })
    ]
    for (const descargar of intentos) {
      try {
        buffer = await descargar()
        if (buffer?.length) break
      } catch (e) { console.log('[scrim2] falló un intento de descarga:', e?.message) }
    }
    if (buffer?.length) return { found, buffer }
    console.log('[scrim2] encontré el adjunto pero no pude descargarlo. mtype:', q.mtype, '| mime:', mime, '| nombre:', nombre)
  }
  if (!found) console.log('[scrim2] no encontré imagen. mtype:', m.mtype, '| adjunto:', infoAdjunto(m), '| citado:', m.quoted?.mtype)
  return { found, buffer: null }
}

function totales(state) {
  return Object.entries(state.equipos).map(([id, equipo]) => {
    let puntos = 0, kills = 0, booyah = 0
    for (const sala of Object.values(state.resultados)) {
      const r = sala[id]
      if (r) { puntos += r.puntos; kills += r.kills; if (r.puesto === 1) booyah++ }
    }
    return { id, ...equipo, puntos, kills, booyah }
  }).sort((a, b) => b.puntos - a.puntos || b.kills - a.kills || b.booyah - a.booyah)
}

const ORDINALES = ['', 'Primera', 'Segunda', 'Tercera', 'Cuarta', 'Quinta', 'Sexta', 'Séptima', 'Octava', 'Novena', 'Décima']
const nombreSala = n => `${ORDINALES[n] || `${n}ª`} sala`

function textoSala(state, n) {
  const filas = Object.entries(state.resultados[n] || {})
    .map(([id, r]) => ({ nombre: state.equipos[id]?.nombre || 'Equipo', ...r }))
    .sort((a, b) => b.puntos - a.puntos)
  if (!filas.length) return `*${nombreSala(n)}*\nSin resultados.`
  return `*${nombreSala(n)}*\n` + filas.map((f, i) =>
    `${i + 1}. ${f.nombre} — Puesto ${f.puesto} · ${f.kills} kills = *${f.puntos} pts*`).join('\n')
}

// ---------- Captions con estilo ----------
const ESTADO_TEXTO = '¡Campeonas de las Eliminatorias!'
const marco = (titulo, cuerpo) => `⸻- 🦩 *${titulo}* -⸻\n\n${cuerpo}`

function captionCampeona(state, conFooter = false) {
  const g = totales(state)[0]
  if (!g) return ''
  let txt = marco('RESULTADO FINAL',
    `⤷𝐂𝐀𝐌𝐏𝐄𝐎𝐍𝐀𝐒 💕\n\n-> 👑 ${negrita(String(g.nombre).toUpperCase())} › ${g.puntos} pts\n\n⊱_ESTADO_ 🏆\n-> 🎀 *${ESTADO_TEXTO}* 🔥`)
  if (conFooter && state.clave) txt += `\n\nUsa *${c('campeona')} ${state.clave}* para enviar las plantillas finales.`
  return txt
}
const capPodio = state => marco('PODIO',
  '⤷𝐆𝐀𝐍𝐀𝐃𝐎𝐑𝐄𝐒 💕\n\n' + totales(state).slice(0, 3).map((e, i) => `-> ${['👑', '🥈', '🥉'][i]} ${negrita(String(e.nombre).toUpperCase())} › ${e.puntos} pts`).join('\n'))
const capTabla = state => marco('TABLA GENERAL',
  '⤷𝐏𝐔𝐍𝐓𝐔𝐀𝐂𝐈𝐎𝐍 💕\n\n' + totales(state).slice(0, MAX_EQUIPOS).map((e, i) => `-> ${i + 1}. ${negrita(String(e.nombre).toUpperCase())} › ${e.puntos} pts`).join('\n'))
const capParticipantes = state => marco('PARTICIPANTES',
  `⤷𝐄𝐐𝐔𝐈𝐏𝐎𝐒 💕 (${Object.keys(state.equipos).length}/${MAX_EQUIPOS})\n\n` + Object.values(state.equipos).map(e => `-> 🎀 ${negrita(String(e.nombre).toUpperCase())}`).join('\n'))

// ---------- Imágenes (sharp) ----------
async function guardarLogo(buffer, file) {
  await sharp(buffer).rotate()
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toFile(file)
}

// Logo completo, SIN máscara circular
async function logoRedondo(file, size) {
  return sharp(file)
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
}

async function logoCuadrado(file, size) {
  return sharp(file).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
}

async function imagenTotal(state) {
  const rows = totales(state)
  const W = 900, rowH = 80, headH = 140
  const H = headH + Math.max(rows.length, 1) * rowH + 40
  const salasJugadas = Math.max(0, ...Object.keys(state.resultados).map(Number))
  const filas = rows.map((r, i) => {
    const y = headH + i * rowH
    return `<rect x="20" y="${y}" width="860" height="${rowH - 8}" rx="14" fill="${i === 0 ? '#3a2a10' : '#1b1f2a'}"/>
    <text x="62" y="${y + 50}" text-anchor="middle" fill="${i < 3 ? '#ff6a00' : '#9aa3b2'}" font-family="Arial,sans-serif" font-size="34" font-weight="700">${i + 1}</text>
    <text x="175" y="${y + 48}" fill="#ffffff" font-family="Arial,sans-serif" font-size="30" font-weight="700">${fit(r.nombre)}</text>
    <text x="700" y="${y + 48}" text-anchor="end" fill="#9aa3b2" font-family="Arial,sans-serif" font-size="30" font-weight="700">${r.kills}</text>
    <text x="860" y="${y + 48}" text-anchor="end" fill="#ff6a00" font-family="Arial,sans-serif" font-size="30" font-weight="700">${r.puntos}</text>`
  }).join('')
  const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="#0f1117"/>
    <text x="450" y="62" text-anchor="middle" fill="#ff6a00" font-family="Arial,sans-serif" font-size="44" font-weight="800">PUNTUACIÓN TOTAL</text>
    <text x="450" y="98" text-anchor="middle" fill="#9aa3b2" font-family="Arial,sans-serif" font-size="24">Después de ${salasJugadas} sala(s)</text>
    <text x="700" y="130" text-anchor="end" fill="#9aa3b2" font-family="Arial,sans-serif" font-size="20" font-weight="700">KILLS</text>
    <text x="860" y="130" text-anchor="end" fill="#9aa3b2" font-family="Arial,sans-serif" font-size="20" font-weight="700">PTS</text>
    ${filas}
  </svg>`)
  const composites = []
  for (let i = 0; i < rows.length; i++) {
    try { composites.push({ input: await logoRedondo(rows[i].logo, 56), left: 100, top: headH + i * rowH + 8 }) } catch {}
  }
  return sharp(svg).composite(composites).png().toBuffer()
}

// ---- Plantilla de .tabla ----
const BASE_TABLA = BASE_ANCHO
const TABLA_FILA_Y0 = 595
const TABLA_FILA_PASO = 92.4
const TABLA_NOMBRE_X = 608
const TABLA_KILLS_X = 988
const TABLA_TOT_X = 1183

async function imagenTablaPlantilla(state) {
  const rows = totales(state).slice(0, MAX_EQUIPOS)
  const base = await sharp(plantillaTabla()).png().toBuffer()
  const { width, height } = await sharp(base).metadata()
  const celda = (x, y, texto, color, size) =>
    `<text x="${x}" y="${y}" text-anchor="middle" fill="${color}" font-family="Arial,sans-serif" font-size="${size}" font-weight="700">${texto}</text>`
  const filas = rows.map((r, i) => {
    const y = TABLA_FILA_Y0 + i * TABLA_FILA_PASO + 14
    return celda(TABLA_NOMBRE_X, y, fit(String(r.nombre).toUpperCase(), 24), '#ffffff', 36) +
      celda(TABLA_KILLS_X, y, r.kills, '#7fd4ff', 42) +
      celda(TABLA_TOT_X, y, r.puntos, '#ff5fe0', 44)
  }).join('')
  const svg = Buffer.from(`<svg width="${width}" height="${height}" viewBox="0 0 ${BASE_TABLA} ${(BASE_TABLA * height) / width}" xmlns="http://www.w3.org/2000/svg">${filas}</svg>`)
  return sharp(base).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer()
}

// ---- Plantilla GANADOR (podio) ----
const BASE_GANADORES = BASE_ANCHO
const PODIO = [
  { cx: 800,  cy: 1185, size: 436 },
  { cx: 288,  cy: 845,  size: 322 },
  { cx: 1313, cy: 845,  size: 322 }
]

async function imagenGanadores(state) {
  const top = totales(state).slice(0, PODIO.length)
  const base = await sharp(plantillaGanadores()).png().toBuffer()
  const { width } = await sharp(base).metadata()
  const k = width / BASE_GANADORES
  const composites = []
  for (let i = 0; i < top.length; i++) {
    const p = PODIO[i]
    const size = Math.round(p.size * k)
    try {
      composites.push({
        input: await logoRedondo(top[i].logo, size),
        left: Math.round(p.cx * k - size / 2),
        top: Math.round(p.cy * k - size / 2)
      })
    } catch (e) { console.log(`[scrim2] no pude poner el logo del puesto ${i + 1} (${top[i].nombre}):`, e?.message) }
  }
  return sharp(base).composite(composites).png().toBuffer()
}

async function imagenParticipantes(state) {
  const equipos = Object.values(state.equipos).slice(0, CENTROS_X.length)
  const base = await sharp(plantillaParticipantes()).png().toBuffer()
  const { width } = await sharp(base).metadata()
  const k = width / BASE_PARTICIPANTES
  const size = Math.round(TAM_LOGO * k)
  const composites = []
  for (let i = 0; i < equipos.length; i++) {
    const { x, y } = CENTROS_X[i]
    try {
      composites.push({
        input: await logoRedondo(equipos[i].logo, size),
        left: Math.round(x * k - size / 2),
        top: Math.round(y * k - size / 2)
      })
    } catch {}
  }
  return sharp(base).composite(composites).png().toBuffer()
}

// ---- Plantilla GANAMOS: logo del campeón en el círculo + 4 nombres en los 4 recuadros ----
// Medido sobre la plantilla Ganamos_aurora (1724 px de ancho) y convertido a base 1599.
// Usa  .ganamos2 <clave> guia  para recibir la plantilla con una cuadrícula y afinar si hace falta.
const BASE_GANAMOS = BASE_ANCHO
const RECUADRO_GANAMOS = { x: 546, y: 876, w: 520, h: 520 }   // dentro del círculo morado (centro ≈ 806, 1136)
const NOMBRES_GANAMOS = [                                     // cx = centro del recuadro, y = base del texto (encima de la línea azul)
  { cx: 309,  y: 674 },   // izquierda arriba
  { cx: 1298, y: 674 },   // derecha arriba
  { cx: 309,  y: 820 },   // izquierda abajo
  { cx: 1298, y: 820 }    // derecha abajo
]
const ANCHO_NOMBRE = 340   // ancho útil de cada recuadro (base 1599)
const FUENTE_NOMBRES = "'Impact','Anton','Bebas Neue','Russo One','Arial Black',sans-serif" // instala una fuente esports en el servidor y ponla primero
const TAM_NOMBRE = 40
const COLOR_NOMBRE = '#ffffff'
const COLOR_BORDE_NOMBRE = '#0a3cff'

async function imagenGanamos(equipo, nombres = []) {
  const base = await sharp(plantillaGanamos()).png().toBuffer()
  const { width, height } = await sharp(base).metadata()
  const k = width / BASE_GANAMOS
  const r = RECUADRO_GANAMOS
  const composites = [{
    input: await logoCuadrado(equipo.logo, Math.round(r.w * k)),
    left: Math.round(r.x * k),
    top: Math.round(r.y * k)
  }]
  const lista = nombres.map(n => String(n || '').trim()).filter(Boolean).slice(0, NOMBRES_GANAMOS.length)
  if (lista.length) {
    const textos = lista.map((n, i) => {
      const { cx, y } = NOMBRES_GANAMOS[i]
      const txt = fit(n.toUpperCase(), 22)
      // los nombres largos se achican para caber en el recuadro
      const size = Math.max(20, Math.min(TAM_NOMBRE, Math.floor((ANCHO_NOMBRE / Math.max(n.length, 1) - 3) / 0.55)))
      const atr = `x="${cx}" y="${y}" text-anchor="middle" font-family="${FUENTE_NOMBRES}" font-size="${size}" font-weight="900" font-style="italic" letter-spacing="3"`
      return `<text ${atr} fill="none" stroke="${COLOR_BORDE_NOMBRE}" stroke-width="7" stroke-linejoin="round">${txt}</text>` +
        `<text ${atr} fill="${COLOR_NOMBRE}">${txt}</text>`
    }).join('')
    const svg = Buffer.from(`<svg width="${width}" height="${height}" viewBox="0 0 ${BASE_GANAMOS} ${height / k}" xmlns="http://www.w3.org/2000/svg">${textos}</svg>`)
    composites.push({ input: svg, left: 0, top: 0 })
  }
  return sharp(base).composite(composites).png().toBuffer()
}

// Plantilla con cuadrícula cada 100 px para medir coordenadas
async function imagenGuia(ruta, baseAncho) {
  const base = await sharp(ruta).png().toBuffer()
  const { width, height } = await sharp(base).metadata()
  const k = width / baseAncho
  const H = height / k
  let g = ''
  for (let x = 0; x <= baseAncho; x += 100) g += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#ffe600" stroke-width="1.5"/><text x="${x + 4}" y="26" fill="#ffe600" stroke="#000" stroke-width="0.8" font-family="Arial" font-size="24" font-weight="700">${x}</text>`
  for (let y = 0; y <= H; y += 100) g += `<line x1="0" y1="${y}" x2="${baseAncho}" y2="${y}" stroke="#00ffd5" stroke-width="1.5"/><text x="4" y="${y - 4}" fill="#00ffd5" stroke="#000" stroke-width="0.8" font-family="Arial" font-size="24" font-weight="700">${y}</text>`
  const svg = Buffer.from(`<svg width="${width}" height="${height}" viewBox="0 0 ${baseAncho} ${H}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`)
  return sharp(base).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer()
}

// ---- Plantilla MAPAS ----
const BASE = BASE_ANCHO
const MAPAS = [
  { nombre: 'Bermuda',    cx: 457, cy: 698 },
  { nombre: 'Purgatorio', cx: 457, cy: 1105 },
  { nombre: 'Kalahari',   cx: 457, cy: 1515 }
]
const TAM_LOGO_MAPA = 304

function ganadorDeSala(state, n) {
  const sala = state.resultados[n] || {}
  const id = Object.keys(sala).find(id => sala[id].puesto === 1)
  return id ? state.equipos[id] : null
}

async function imagenMapas(state) {
  const base = await sharp(plantillaMapas()).png().toBuffer()
  const { width } = await sharp(base).metadata()
  const k = width / BASE
  const size = Math.round(TAM_LOGO_MAPA * k)
  const composites = []
  for (let n = 1; n <= MAPAS.length; n++) {
    const equipo = ganadorDeSala(state, n)
    if (!equipo) continue
    try {
      composites.push({
        input: await logoRedondo(equipo.logo, size),
        left: Math.round(MAPAS[n - 1].cx * k - size / 2),
        top: Math.round(MAPAS[n - 1].cy * k - size / 2)
      })
    } catch {}
  }
  return sharp(base).composite(composites).png().toBuffer()
}
const capMapas = state => marco('GANADORES POR MAPA',
  '⤷𝐌𝐀𝐏𝐀𝐒 💕\n\n' + MAPAS.map((mp, i) => `-> 🗺️ ${mp.nombre} › ${negrita(String(ganadorDeSala(state, i + 1)?.nombre || '-').toUpperCase())}`).join('\n'))

// ---------- Comandos ----------
async function ejecutar(m, { conn, args, command, isOwner }) {
  const chatActual = m.chat
  const sender = conn.decodeJid(m.sender)
  const comando = baseDe[String(command).toLowerCase()] || null
  if (!comando) return

  // ---- Permisos: owners y números/LID de global.scrimUsers2 (o scrimUsers si no existe) ----
  const soloDigitos = valor => String(valor || '').replace(/[:@].*$/, '').replace(/\D/g, '')
  const idsQuienEscribe = [...new Set([m.sender, m.key?.participant, m.key?.participantAlt, m.key?.participantPn, m.senderLid, m.senderPn]
    .map(soloDigitos).filter(Boolean))]
  const permitidos = (global.scrimUsers2 || global.scrimUsers || []).map(soloDigitos).filter(Boolean)
  const autorizado = Boolean(isOwner) || idsQuienEscribe.some(id => permitidos.includes(id))
  if (!autorizado && comando !== 'scrim') {
    return m.reply(`⛔ No tienes permiso para usar los comandos del scrim.\n\nTu ID: ${idsQuienEscribe.join(' / ') || 'desconocido'}\nUn owner debe agregarlo en config.js → global.scrimUsers2`)
  }
  const admin = autorizado

  // ---- Clave: "<comando> 1234 ..." apunta al scrim del grupo de logos ----
  let group = chatActual
  let claveUsada = null
  const primero = String(args[0] || '')
  const pareceClave = /^\d{4}$/.test(primero)
  if (pareceClave && comando !== 'scrim' && comando !== 'iniciarscrim') {
    const origen = leerClaves()[primero]
    if (origen) { claveUsada = primero; group = origen; args = args.slice(1) }
  }

  if (RESULTADOS.has(comando)) {
    if (!claveUsada) {
      return m.reply(pareceClave
        ? '❌ Clave incorrecta o ese scrim ya no existe.'
        : `🔐 Este comando se usa en el *grupo de resultados* con la clave del scrim.\nEjemplo: ${c(comando)} 1234`)
    }
    if (group === chatActual) {
      return m.reply('🚫 Los resultados no se envían en el grupo de logos. Usa este comando en el grupo de resultados.')
    }
  }

  const state = load(group)
  const sendImage = (image, caption = '') => conn.sendMessage(chatActual, { image, caption })
  const sendDocumento = (buffer, fileName, caption = '') =>
    conn.sendMessage(chatActual, { document: buffer, mimetype: 'image/png', fileName, caption })
  const reaccionar = emoji => conn.sendMessage(chatActual, { react: { text: emoji, key: m.key } }).catch(() => {})
  const usoPuntos = `${c('puntos')} ${state.clave || ''}`.trim()

  // auto = true (viene de .puntos2): solo reacción 👍 + lista en texto
  const cerrarSala = async (auto = false) => {
    const n = state.salaActual
    if (auto) {
      await reaccionar('👍')
      await m.reply(textoSala(state, n))
    } else {
      await m.reply(textoSala(state, n))
      await sendImage(await imagenTotal(state), `Puntuación total tras la ${nombreSala(n).toLowerCase()}`)
    }
    if (n >= state.totalSalas) {
      state.activo = false
      save(group, state)
      await m.reply('🏆 *Scrim finalizado.* ¡Gracias por participar!')
      if (plantillaGanadores()) {
        await sendImage(await imagenGanadores(state), captionCampeona(state, true))
      } else {
        await m.reply(captionCampeona(state, true))
      }
    } else {
      state.salaActual = n + 1
      save(group, state)
      if (!auto) await m.reply(`➡️ Ahora se juega la *${nombreSala(state.salaActual).toLowerCase()}*. Envíen ${usoPuntos} con una línea por equipo: <n.º>. <equipo> <puesto> <kills>`)
    }
  }

  try {
    switch (comando) {
      case 'scrimversion': {
        const plantillas = ['participantes', 'ganadores', 'tabla', 'ganamos', 'mapas']
          .map(t => `${buscarPlantilla(t) ? '✅' : '❌'} ${rutaPlantilla(t)}`)
          .join('\n')
        return m.reply(
          `🧩 *Scrim Free Fire (Team 2)*\n` +
          `Versión: *${SCRIM_VERSION}* (${SCRIM_FECHA})\n` +
          `Sufijo de comandos: *${SUFIJO}*\n` +
          `Scrim activo en este grupo: ${state.activo ? `sí (sala ${state.salaActual}/${state.totalSalas})` : 'no'}\n` +
          `Equipos registrados: ${Object.keys(state.equipos).length}/${MAX_EQUIPOS}\n` +
          `Datos de este grupo: ${path.resolve(stateFile(group))}\n` +
          `Personas autorizadas en config: ${permitidos.length}\n\n` +
          `*Plantillas encontradas*\n${plantillas}`
        )
      }

      case 'iniciarscrim': {
        if (state.activo) {
          return m.reply(`⚠️ Ya hay un scrim activo en este grupo. Solo se permite uno a la vez.\nUsa *${c('finscrim')}* para terminarlo y luego *${c('iniciarscrim')}* para abrir uno nuevo.`)
        }
        const total = Math.min(Math.max(parseInt(args[0]) || 6, 1), 20)
        borrarLogosGrupo(group)
        const clave = nuevaClave(group)
        save(group, { activo: true, salaActual: 1, totalSalas: total, equipos: {}, resultados: {}, clave, integrantes: [] })

        // La clave va por privado para que no la vea todo el grupo de logos
        let enPrivado = false
        try {
          await conn.sendMessage(sender, { text: `🔐 *Clave del scrim:* ${clave}\n\nÚsala en el grupo de resultados:\n${c('puntos')} ${clave}\n${c('tabla')} ${clave}\n${c('ganamos')} ${clave} Nombre1/Nombre2/Nombre3/Nombre4\n${c('campeona')} ${clave}` })
          enPrivado = true
        } catch {}
        await m.reply(`🔥 *SCRIM FREE FIRE iniciado* (${total} salas)\n\nPara registrar un equipo envía su *logo* con el texto:\n${c('scrim')} Nombre del equipo\n\nPuede registrarlos una sola persona o cada equipo por separado (máx. ${MAX_EQUIPOS}).\n\n` +
          (enPrivado ? '🔐 La clave de 4 números te llegó por privado. Si no la ves, usa ' + c('clave') + '.' : `🔐 No pude escribirte por privado. Clave: *${clave}*`))
        return
      }

      // Reenvía la clave por privado (solo en el grupo de logos)
      case 'clave': {
        if (!state.clave) return m.reply(`No hay clave en este grupo. Abre un scrim con ${c('iniciarscrim')}.`)
        try {
          await conn.sendMessage(sender, { text: `🔐 Clave del scrim: *${state.clave}*` })
          return m.reply('🔐 Te envié la clave por privado.')
        } catch {
          return m.reply(`🔐 No pude escribirte por privado. Clave: *${state.clave}*`)
        }
      }

      // imagen adjunta + ".scrim2 Nombre del equipo"  (lo puede usar cualquier integrante)
      case 'scrim': {
        if (!state.activo) return m.reply(`No hay un scrim activo en este grupo. Un admin debe usar ${c('iniciarscrim')}.`)
        if (Object.keys(state.resultados).length) return m.reply('El scrim ya empezó, ya no se pueden registrar equipos.')
        let nombre = args.join(' ').trim()
        if (!nombre) nombre = captionAdjunto(m)
        const { found, buffer: image } = await getImage(conn, m)
        if (!nombre || !found) return m.reply(`Formato incorrecto. Envía el *logo* (como foto o como archivo) con el texto:\n${c('scrim')} Nombre del equipo`)
        if (!image) return m.reply('No pude descargar el logo. Envíalo de nuevo como foto o como archivo PNG/JPG.')

        const id = teamKey(nombre)
        const existente = state.equipos[id]
        const esNuevo = !existente
        if (existente && existente.owner !== sender && !admin) {
          return m.reply('Ya existe un equipo con ese nombre registrado por otra persona.')
        }
        if (esNuevo && Object.keys(state.equipos).length >= MAX_EQUIPOS) {
          return m.reply(`Ya se alcanzó el máximo de ${MAX_EQUIPOS} equipos.`)
        }

        const logo = path.join(LOGO_DIR, `${keyOf(group)}_${id}.png`)
        try {
          await guardarLogo(image, logo)
        } catch {
          return m.reply('No pude leer ese archivo como imagen. Usa un logo en PNG, JPG o WebP.')
        }
        state.equipos[id] = { nombre, logo, owner: existente?.owner || sender }
        save(group, state)
        await m.reply(`✅ Equipo *${nombre}* ${esNuevo ? 'registrado' : 'actualizado'} (${Object.keys(state.equipos).length}/${MAX_EQUIPOS}).`)
        if (esNuevo && Object.keys(state.equipos).length === MAX_EQUIPOS && plantillaParticipantes()) {
          await sendImage(await imagenParticipantes(state), capParticipantes(state))
        }
        return
      }

      case 'quitarequipo': {
        if (!state.activo) return m.reply('No hay un scrim activo en este grupo.')
        if (Object.keys(state.resultados).length) return m.reply('El scrim ya empezó, no se pueden quitar equipos.')
        const nombre = args.join(' ').trim()
        if (!nombre) return m.reply(`Usa: ${c('quitarequipo')} Nombre del equipo`)
        const id = teamKey(nombre)
        const eq = state.equipos[id]
        if (!eq) return m.reply(`No encontré el equipo *${nombre}*.`)
        try { fs.unlinkSync(eq.logo) } catch {}
        delete state.equipos[id]
        save(group, state)
        return m.reply(`🗑️ Equipo *${eq.nombre}* eliminado (${Object.keys(state.equipos).length}/${MAX_EQUIPOS}).`)
      }

      // .puntos2 <clave>  (una línea por equipo: "<n.º>. <equipo> <puesto> <kills>" o "<n.º o nombre> <puesto> <kills>")
      case 'puntos': {
        if (!state.activo) return m.reply('No hay un scrim activo para esa clave.')
        const ids = Object.keys(state.equipos) // mismo orden que .equipos2

        const reCmd = new RegExp(`^\\s*[.!#/]?${escapeRe(cmd('puntos'))}\\s*`, 'i')
        let crudo = String(m.text || args.join(' ')).replace(reCmd, '')
        if (claveUsada) crudo = crudo.replace(/^\s*\d{4}/, '') // quita la clave
        const lineas = crudo.split(/[\n/]+/).map(l => l.trim()).filter(Boolean)
        const ayuda = 'Pega la lista de participantes, una línea por equipo:\n<n.º>. <equipo> <puesto> <kills>\n\n' +
          `${usoPuntos}\n1. Team Liquid 1 3\n2. T1 2 5\n3. Fnatic 3 6\n\n` +
          `También funciona el formato corto: ${usoPuntos}\n1 3 8\n2 1 12\n\nMira los números con ${c('lista')} ${state.clave}`
        if (!lineas.length) return m.reply(ayuda)

        const errores = []
        const entradas = []
        const vistos = new Set()

        lineas.forEach((linea, i) => {
          const mNum = linea.match(/^(\d+)\s*[.)]\s+(.*)$/)
          const numLista = mNum ? Number(mNum[1]) : null
          const cuerpo = mNum ? mNum[2] : linea
          const t = cuerpo.split(/\s+/)
          const kills = Number(t[t.length - 1])
          const puesto = Number(t[t.length - 2])
          const ref = t.slice(0, -2).join(' ') || (numLista ? String(numLista) : '')
          const pre = `Línea ${i + 1} ("${linea}")`

          if (t.length < 2 || !ref || !Number.isInteger(puesto) || !Number.isInteger(kills)) {
            return errores.push(`${pre}: formato incorrecto.`)
          }
          if (puesto < 1 || puesto > MAX_EQUIPOS) return errores.push(`${pre}: el puesto debe ser de 1 a ${MAX_EQUIPOS}.`)
          if (kills < 0) return errores.push(`${pre}: las kills no pueden ser negativas.`)

          let id
          if (/^\d+$/.test(ref)) id = ids[Number(ref) - 1]
          else {
            id = state.equipos[teamKey(ref)] ? teamKey(ref) : undefined
            if (!id && numLista) id = ids[numLista - 1]
          }
          if (!id) return errores.push(`${pre}: no encontré el equipo "${ref}".`)

          if (state.equipos[id].owner !== sender && !admin) {
            return errores.push(`${pre}: el equipo *${state.equipos[id].nombre}* no lo registraste tú.`)
          }
          if (vistos.has(id)) return errores.push(`${pre}: el equipo *${state.equipos[id].nombre}* está repetido en el mensaje.`)
          vistos.add(id)
          entradas.push({ id, puesto, kills })
        })

        const salaActual = state.resultados[state.salaActual] || {}
        const candidata = { ...salaActual }
        for (const { id, puesto, kills } of entradas) {
          candidata[id] = { puesto, kills, puntos: calcPuntos(puesto, kills) }
        }
        const porPuesto = {}
        for (const [id, r] of Object.entries(candidata)) {
          if (!porPuesto[r.puesto]) porPuesto[r.puesto] = []
          porPuesto[r.puesto].push(state.equipos[id]?.nombre || 'Equipo')
        }
        for (const [puesto, nombres] of Object.entries(porPuesto)) {
          if (nombres.length > 1) errores.push(`El puesto ${puesto} está repetido: ${nombres.join(' y ')}.`)
        }

        // Todo o nada
        if (errores.length) {
          return m.reply(`❌ No se guardó nada. Corrige esto y reenvía el mensaje completo:\n\n${errores.join('\n')}`)
        }

        state.resultados[state.salaActual] = candidata
        save(group, state)

        const registrados = Object.entries(candidata)
          .map(([id, r]) => ({ nombre: state.equipos[id].nombre, ...r }))
          .sort((a, b) => a.puesto - b.puesto)
        const pendientes = ids.filter(id => !candidata[id]).map(id => state.equipos[id].nombre)

        // Sala completa: se cierra sola y se pasa a la siguiente
        if (!pendientes.length && admin) return cerrarSala(true)

        let texto = `📋 *${nombreSala(state.salaActual)} — así va la lista*\n` +
          registrados.map(f => `${f.puesto}. ${f.nombre} — ${f.kills} kills = *${f.puntos} pts*`).join('\n')
        texto += pendientes.length
          ? `\n\n⏳ Faltan (${pendientes.length}): ${pendientes.join(', ')}`
          : `\n\n✅ Todos los equipos tienen puntos. Un admin puede usar ${c('cerrarsala')} ${state.clave}.`
        return m.reply(texto)
      }

      case 'borrarsala': {
        if (!Object.keys(state.equipos).length) return m.reply('No hay equipos registrados para esa clave.')

        const arg = String(args[0] || '').toLowerCase()
        const uso = c('borrarsala') + ' ' + state.clave

        if (['todas', 'todo', 'todos'].includes(arg)) {
          if (!Object.keys(state.resultados).length) return m.reply('No hay resultados guardados.')
          state.resultados = {}
          state.salaActual = 1
          state.activo = true
          save(group, state)
          return m.reply(`🗑️ Se borraron *todos* los resultados. Los equipos siguen registrados.\n➡️ Vuelve a empezar por la *primera sala* con ${usoPuntos}`)
        }

        const jugadas = Object.keys(state.resultados).map(Number)
        if (!jugadas.length) return m.reply('No hay resultados guardados.')
        const ultima = Math.max(...jugadas)
        const n = arg ? parseInt(arg) : ultima
        if (!Number.isInteger(n) || n < 1) return m.reply(`Usa:\n${uso} → borra la última sala con resultados\n${uso} 2 → borra la sala 2\n${uso} todas → borra todo`)
        if (!state.resultados[n]) return m.reply(`La ${nombreSala(n).toLowerCase()} no tiene resultados guardados.`)
        if (n !== ultima) {
          return m.reply(`Solo se puede borrar desde la última sala con resultados (la ${nombreSala(ultima).toLowerCase()}).\nBorra primero esa, o usa *${uso} todas*.`)
        }

        delete state.resultados[n]
        state.salaActual = n
        state.activo = true
        save(group, state)
        return m.reply(`🗑️ Resultados de la *${nombreSala(n).toLowerCase()}* eliminados.\n➡️ Envía de nuevo ${usoPuntos} para la ${nombreSala(n).toLowerCase()}.`)
      }

      case 'cerrarsala': {
        if (!state.activo) return m.reply('No hay un scrim activo para esa clave.')
        return cerrarSala()
      }

      case 'tabla': {
        if (!Object.keys(state.resultados).length) return m.reply('Aún no hay resultados.')
        const tieneTabla = Boolean(plantillaTabla())
        if (!tieneTabla) await m.reply(`⚠️ No encontré la plantilla de la tabla. Debe estar en:\n${rutaPlantilla('tabla')}\nTe muestro la tabla genérica.`)
        const imagen = tieneTabla ? await imagenTablaPlantilla(state) : await imagenTotal(state)
        return sendImage(imagen, capTabla(state))
      }

      case 'equipos': {
        const lista = Object.values(state.equipos)
        if (!lista.length) return m.reply('Aún no hay equipos registrados.')
        return m.reply(`*Equipos registrados (${lista.length}/${MAX_EQUIPOS})*\n` + lista.map((e, i) => `${i + 1}. ${e.nombre}`).join('\n'))
      }

      case 'participantes': {
        if (!Object.keys(state.equipos).length) return m.reply('Aún no hay equipos registrados.')
        if (!plantillaParticipantes()) return m.reply(`Falta la plantilla de participantes. Debe estar en:\n${rutaPlantilla('participantes')}`)
        return sendImage(await imagenParticipantes(state), capParticipantes(state))
      }

      case 'ganadores': {
        if (!Object.keys(state.resultados).length) return m.reply('Aún no hay resultados.')
        if (!plantillaGanadores()) return m.reply(`Falta la plantilla de ganadores. Debe estar en:\n${rutaPlantilla('ganadores')}`)
        return sendImage(await imagenGanadores(state), capPodio(state))
      }

      // .ganamos2 <clave> Camilo/Valentina/Carlos/Rafael  → guarda los 4 nombres y envía el flyer del campeón
      // .ganamos2 <clave>                                 → usa los nombres ya guardados
      // .ganamos2 <clave> guia                            → plantilla con cuadrícula para calibrar posiciones
      case 'ganamos': {
        if (!plantillaGanamos()) return m.reply(`Falta la plantilla de ganamos. Debe estar en:\n${rutaPlantilla('ganamos')}`)
        const texto = args.join(' ').trim()
        if (texto.toLowerCase() === 'guia') {
          return sendDocumento(await imagenGuia(plantillaGanamos(), BASE_GANAMOS), 'guia_ganamos.png', `Cuadrícula cada 100 px (ancho base ${BASE_GANAMOS}). Amarillo = X, verde = Y.`)
        }
        if (!Object.keys(state.resultados).length) return m.reply('Aún no hay resultados.')
        if (texto) {
          const nombres = texto.split(/[\/,\n]+/).map(s => s.trim()).filter(Boolean)
          if (nombres.length > NOMBRES_GANAMOS.length) return m.reply(`Máximo ${NOMBRES_GANAMOS.length} integrantes. Ejemplo: ${c('ganamos')} ${state.clave} Camilo/Valentina/Carlos/Rafael`)
          state.integrantes = nombres
          save(group, state)
        }
        const equipo = totales(state)[0]
        if (!equipo) return m.reply('Aún no hay resultados.')
        return sendImage(await imagenGanamos(equipo, state.integrantes), captionCampeona(state))
      }

      case 'mapas': {
        const faltan = MAPAS.map((_, i) => i + 1).filter(n => !ganadorDeSala(state, n))
        if (faltan.length) {
          return m.reply('⏳ Aún no se puede enviar el flyer de mapas. Faltan los resultados de: ' +
            faltan.map(n => `${nombreSala(n).toLowerCase()} (${MAPAS[n - 1].nombre})`).join(', ') + '.')
        }
        if (!plantillaMapas()) return m.reply(`Falta la plantilla de mapas. Debe estar en:\n${rutaPlantilla('mapas')}`)
        return sendImage(await imagenMapas(state), capMapas(state))
      }

      // .enviartodo2 / .campeona2 — envía todas las plantillas como DOCUMENTO (PNG sin compresión).
      // Las que aún no se pueden generar se omiten y se avisa.
      case 'enviartodo':
      case 'campeona': {
        const hayEquipos = Object.keys(state.equipos).length > 0
        const hayResultados = Object.keys(state.resultados).length > 0
        const mapasListos = MAPAS.every((_, i) => ganadorDeSala(state, i + 1))
        if (!hayEquipos) return m.reply('Aún no hay equipos registrados, no hay nada que enviar.')

        const ranking = hayResultados ? totales(state) : []
        const tareas = [
          {
            nombre: 'Participantes', archivo: 'participantes',
            listo: hayEquipos, motivo: 'no hay equipos',
            plantilla: plantillaParticipantes,
            generar: () => imagenParticipantes(state),
            caption: capParticipantes(state)
          },
          {
            nombre: 'Tabla', archivo: 'tabla',
            listo: hayResultados, motivo: 'aún no hay resultados',
            plantilla: () => true,
            generar: () => (plantillaTabla() ? imagenTablaPlantilla(state) : imagenTotal(state)),
            caption: hayResultados ? capTabla(state) : ''
          },
          {
            nombre: 'Ganadores', archivo: 'ganadores',
            listo: hayResultados, motivo: 'aún no hay resultados',
            plantilla: plantillaGanadores,
            generar: () => imagenGanadores(state),
            caption: hayResultados ? capPodio(state) : ''
          },
          {
            nombre: 'Ganamos', archivo: 'ganamos',
            listo: hayResultados, motivo: 'aún no hay resultados',
            plantilla: plantillaGanamos,
            generar: () => imagenGanamos(ranking[0], state.integrantes),
            caption: hayResultados ? captionCampeona(state) : ''
          },
          {
            nombre: 'Mapas', archivo: 'mapas',
            listo: mapasListos, motivo: 'faltan ganadores de alguna de las 3 primeras salas',
            plantilla: plantillaMapas,
            generar: () => imagenMapas(state),
            caption: mapasListos ? capMapas(state) : ''
          }
        ]

        await reaccionar('⏳')
        await m.reply('📦 Generando las plantillas en alta calidad, un momento...')

        const enviadas = []
        const omitidas = []
        for (const t of tareas) {
          if (!t.listo) { omitidas.push(`${t.nombre} (${t.motivo})`); continue }
          if (!t.plantilla()) { omitidas.push(`${t.nombre} (falta la plantilla: ${rutaPlantilla(t.archivo)})`); continue }
          try {
            const buffer = await t.generar()
            await sendDocumento(buffer, `${t.archivo}_scrim.png`, t.caption)
            enviadas.push(t.nombre)
          } catch (e) {
            console.error(`[scrim2] ${comando}: falló "${t.nombre}":`, e?.message)
            omitidas.push(`${t.nombre} (error al generarla)`)
          }
        }

        await reaccionar(enviadas.length ? '✅' : '❌')
        let resumen = enviadas.length ? `✅ Enviadas como documento: ${enviadas.join(', ')}.` : '❌ No se pudo enviar ninguna plantilla.'
        if (omitidas.length) resumen += `\n\n⚠️ Omitidas:\n` + omitidas.map(o => `• ${o}`).join('\n')
        return m.reply(resumen)
      }

      case 'sorteosalas': {
        const lista = Object.values(state.equipos)
        if (!lista.length) return m.reply('Aún no hay equipos registrados.')
        const n = args[0] === undefined ? state.totalSalas : Number(args[0])
        if (!Number.isInteger(n) || n < 1) return m.reply(`Usa: ${c('sorteosalas')} ${state.clave} <número de salas>\nEjemplo: ${c('sorteosalas')} ${state.clave} 4`)
        if (n > lista.length) return m.reply(`Solo hay ${lista.length} equipos registrados, no se pueden sortear ${n} salas sin repetir equipos.`)
        const mezcla = [...lista]
        for (let i = mezcla.length - 1; i > 0; i--) {
          const j = crypto.randomInt(i + 1)
          ;[mezcla[i], mezcla[j]] = [mezcla[j], mezcla[i]]
        }
        const elegidos = mezcla.slice(0, n)
        return m.reply('🎲 *SORTEO DE SALAS*\n\n' +
          elegidos.map((e, i) => `🏠 ${nombreSala(i + 1)} → *${e.nombre}*`).join('\n'))
      }

      // .lista2 <clave> — equipos en lista numerada, lista para copiar, escribir puesto y kills, y enviar
      case 'lista':
      case 'listapuntos': {
        const lista = Object.values(state.equipos)
        if (!lista.length) return m.reply('Aún no hay equipos registrados.')
        await m.reply(`📋 Copia el siguiente mensaje, escribe *${usoPuntos}* en la primera línea y, después de cada equipo, su *puesto* y sus *kills*. Ejemplo: 1. Team Liquid 1 3`)
        // Sin el comando arriba a propósito, para que el bot no lo tome como comando al enviarlo
        return m.reply(lista.map((e, i) => `${i + 1}. ${e.nombre} `).join('\n'))
      }

      case 'menuscrim':
      case 'scrimmenu': {
        return m.reply([
          `🔥 *MENÚ SCRIM FREE FIRE — TEAM 2* (v${SCRIM_VERSION})`,
          '',
          '*Grupo de LOGOS*',
          `• ${c('iniciarscrim')} <salas> — abre un scrim y genera la clave de 4 números`,
          `• ${c('scrim')} <nombre> + logo — registra un equipo (lo puede usar cualquiera)`,
          `• ${c('quitarequipo')} <nombre> — elimina un equipo (antes de empezar)`,
          `• ${c('equipos')} — lista de equipos registrados`,
          `• ${c('participantes')} — flyer de participantes`,
          `• ${c('clave')} — te reenvía la clave por privado`,
          `• ${c('finscrim')} — termina el scrim`,
          '',
          '*Grupo de RESULTADOS* (siempre con la clave: .comando2 1234 ...)',
          `• ${c('lista')} <clave> — equipos en lista para copiar y completar`,
          `• ${c('puntos')} <clave> — resultados de la sala (1. Equipo puesto kills)`,
          `• ${c('cerrarsala')} <clave> — cierra la sala y manda la puntuación total`,
          `• ${c('borrarsala')} <clave> [n | todas] — borra resultados para corregirlos`,
          `• ${c('sorteosalas')} <clave> <n> — sortea los equipos que donan cada sala`,
          `• ${c('tabla')} <clave> — tabla de puntuación`,
          `• ${c('ganadores')} <clave> — flyer de ganadores`,
          `• ${c('ganamos')} <clave> Nom1/Nom2/Nom3/Nom4 — flyer GANAMOS con logo e integrantes`,
          `• ${c('mapas')} <clave> — flyer de ganadores por mapa`,
          `• ${c('enviartodo')} <clave> — todas las plantillas como documento`,
          `• ${c('campeona')} <clave> — envía las plantillas finales`,
          '',
          '*Otros*',
          `• ${c('scrimversion')} — versión y plantillas`,
          `• ${c('menuscrim')} — este menú`
        ].join('\n'))
      }

      case 'finscrim': {
        if (!state.activo) return m.reply('No hay un scrim activo en este grupo.')
        state.activo = false
        save(group, state)
        return m.reply(`Scrim finalizado. Puedes ver los resultados con ${c('tabla')} <clave> en el grupo de resultados, o abrir uno nuevo con ${c('iniciarscrim')}.`)
      }
    }
  } catch (error) {
    console.error('Error en scrim2:', error)
    return m.reply('Ocurrió un error con el scrim. Inténtalo de nuevo en un momento.')
  }
}

// Un solo carril: así dos grupos (logos y resultados) no pisan el mismo archivo de datos
const handler = (m, ctx) => enCola('scrim2', () => ejecutar(m, ctx))

handler.help = [
  `${cmd('iniciarscrim')} <salas>`,
  `${cmd('scrim')} <nombre del equipo> (con logo)`,
  `${cmd('quitarequipo')} <nombre>`,
  `${cmd('puntos')} <clave> (una línea por equipo: <n.º>. <equipo> <puesto> <kills>)`,
  `${cmd('cerrarsala')} <clave>`, `${cmd('borrarsala')} <clave> [n | todas]`, `${cmd('tabla')} <clave>`, cmd('equipos'),
  cmd('participantes'), `${cmd('ganadores')} <clave>`, cmd('finscrim'), cmd('scrimversion'),
  `${cmd('ganamos')} <clave> Nom1/Nom2/Nom3/Nom4`, `${cmd('sorteosalas')} <clave> <n>`, `${cmd('mapas')} <clave>`,
  `${cmd('lista')} <clave>`, cmd('menuscrim'), `${cmd('enviartodo')} <clave>`, `${cmd('campeona')} <clave>`, cmd('clave')
]
handler.tags = ['game']
handler.command = BASES.map(cmd)
handler.group = true

export default handler