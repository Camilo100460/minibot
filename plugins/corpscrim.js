/*
 * ===================== SCRIM FREE FIRE — FLUJO DE TRABAJO =====================
 *
 * 1. PREPARACIÓN (una sola vez)
 *    - Guardar los flyers vacíos en la raíz del bot (o donde indique CARPETA_PLANTILLAS):
 *        participantesducks.jpeg  (12 recuadros)
 *        ganadorducks.jpeg        (1 recuadro del ganador)
 *        tabladucks.jpeg          (tabla: equipo, S1-S4 y TOT)
 *        Ganamos_.jpg y Mapas-scrim_.jpg (extras)
 *
 * 2. INICIO  — admin: .iniciarscrim <salas>        (ej: .iniciarscrim 4)
 *    - Solo puede haber UN scrim activo por grupo. Si ya hay uno, primero
 *      hay que terminarlo con .finscrim.
 *    - Cada grupo de WhatsApp es independiente (datos y logos separados).
 *
 * 3. REGISTRO — .scrim1 Nombre del equipo  + logo adjunto
 *    - LO PUEDE USAR CUALQUIER INTEGRANTE del grupo (no requiere permiso).
 *    - Lo puede hacer una sola persona (los 12 equipos) o 12 personas distintas.
 *    - Cada equipo se identifica por su NOMBRE. Reenviar el mismo nombre
 *      actualiza el logo (solo quien lo registró o un autorizado).
 *    - Los mensajes de un mismo grupo se procesan UNO A LA VEZ (cola), así que
 *      se pueden enviar los 12 logos seguidos sin que se pisen.
 *    - Al registrarse el equipo 12, el bot envía el flyer PARTICIPANTES.
 *      También se puede pedir con .participantes
 *    - Al completarse los 12 equipos, el creador recibe por privado un CSV
 *      compatible con Excel. Se puede reenviar con .hojascrim.
 *    - Admin: .quitarequipo <nombre> elimina un equipo (antes de empezar).
 *
 * 4. CADA SALA — .puntos  (UN solo mensaje, una línea por equipo)
 *    Tip: .lista envía los equipos en lista numerada, lista para copiar,
 *    escribir el puesto y las kills de cada uno, y enviar con .puntos arriba.
 *    Formato nuevo: se pega la lista de participantes con la numeración
 *        .puntos
 *        1. Team Liquid 1 3
 *        2. T1 2 5
 *        3. Fnatic 3 6
 *    - Cada línea: <n.º>. <nombre del equipo> <puesto> <kills>
 *    - Si el nombre no coincide con el registrado, se usa el n.º de la lista
 *      (mismo orden que .equipos).
 *    Formato corto (también funciona):
 *        .puntos
 *        1 3 8
 *        2 1 12
 *        Los Pros 4 7
 *    - Cada línea: <n.º de equipo o nombre> <puesto> <kills>
 *      (los números salen de .equipos)
 *    - Todo o nada: si hay algún error no se guarda nada y el bot lista los errores.
 *    - No se permite repetir un puesto dentro de la misma sala.
 *    - Se puede corregir reenviando .puntos (solo los equipos a corregir)
 *      antes de cerrar la sala.
 *
 * 5. CIERRE DE SALA — admin: .cerrarsala
 *    - Envía el texto con los puntos de la sala y la IMAGEN de puntuación total.
 *
 * 6. FINAL — al cerrar la última sala (o con .finscrim)
 *    - El scrim queda inactivo y se envía el flyer GANADOR (1.º lugar).
 *    - Desempate: más puntos, luego más kills, luego más booyahs.
 *
 * 7. EXTRAS
 *    - .tabla              tabla con el nombre de cada equipo, puntos de S1 a S4 y TOT
 *    - .ganamos [equipo]   flyer GANAMOS con el logo del líder (o del equipo indicado)
 *    - .sorteosalas <n>    (admin) sortea n equipos distintos que donan cada sala
 *    - .mapas              flyer MAPAS con el logo del ganador (puesto 1) de cada mapa:
 *                          1.ª sala = Bermuda, 2.ª = Purgatorio, 3.ª = Kalahari.
 *                          Solo se envía cuando las 3 salas ya tienen ganador.
 *    - .lista              envía los equipos en lista numerada para copiar y completar con .puntos
 *    - .menuscrim          menú con todos los comandos del scrim
 *
 * 8. PERMISOS Y GRUPOS
 *    - .scrim1 (registrar equipo + logo) lo puede usar CUALQUIER integrante del grupo.
 *    - TODOS LOS DEMÁS comandos solo pueden usarlos los owners del bot y los números/LID
 *      listados en global.scrimUsers (config.js). Quien no esté, recibe su ID para que se lo agreguen.
 *    - Cada grupo es independiente: sus equipos, logos y puntos viven en archivos propios
 *      (scrim-data/<grupo>.json y scrim-data/logos/<grupo>_*.png).
 *
 * 9. VERIFICAR — .scrimversion
 *    - Muestra la versión cargada del plugin y qué plantillas encuentra el bot.
 *
 * 10. CORREGIR RESULTADOS — admin: .borrarsala [n | todas]
 *    - .borrarsala          borra los resultados de la última sala que tenga puntos
 *    - .borrarsala 2        borra los de esa sala (solo si es la última con resultados)
 *    - .borrarsala todas    borra los resultados de todas las salas y vuelve a la sala 1
 *    - Los equipos y sus logos no se tocan. Si el scrim ya había terminado, se reactiva.
 * ==============================================================================
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from '../lib/sharp.js'

// ---------- Versión del plugin (súbela cada vez que edites el archivo) ----------
const SCRIM_VERSION = '1.6.2'
const SCRIM_FECHA = '2026-11-12'

// ---------- Rutas ----------
const DATA_DIR = './scrim-data'
const LOGO_DIR = path.join(DATA_DIR, 'logos')

// Plantillas: nombre EXACTO del archivo y carpeta donde están.
// CARPETA_PLANTILLAS = '.' es la raíz del bot (C:\maybot\pain-bot). Cámbiala si las guardas en otra carpeta,
// por ejemplo './scrim-data' o una ruta completa como 'C:/maybot/pain-bot/imagenes'.
const CARPETA_PLANTILLAS = '.'
const PLANTILLAS = {
  participantes: 'participantesducks.jpeg',
  ganadores: 'ganadorducks.jpeg',
  tabla: 'tabladucks.jpeg',
  ganamos: 'Ganamos_.jpg',
  mapas: 'Mapas-scrim_.jpg'
}

// Ruta exacta (absoluta) donde el bot espera cada plantilla
const rutaPlantilla = tipo => path.resolve(CARPETA_PLANTILLAS, PLANTILLAS[tipo])

// Devuelve la ruta de la plantilla si existe, o null si no está en esa ubicación exacta.
function buscarPlantilla(tipo) {
  const ruta = rutaPlantilla(tipo)
  if (fs.existsSync(ruta)) return ruta
  console.log(`[scrim] no encontré la plantilla "${tipo}". La busqué en: ${ruta}`)
  return null
}
const plantillaParticipantes = () => buscarPlantilla('participantes')
const plantillaGanadores = () => buscarPlantilla('ganadores')
const plantillaTabla = () => buscarPlantilla('tabla')
const plantillaGanamos = () => buscarPlantilla('ganamos')
const plantillaMapas = () => buscarPlantilla('mapas')
fs.mkdirSync(LOGO_DIR, { recursive: true })

// ---------- Puntos (ajústalos a tu reglamento) ----------
const PUNTOS_PUESTO = { 1: 12, 2: 9, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1 }
const PUNTOS_KILL = 1
const MAX_EQUIPOS = 12
const calcPuntos = (puesto, kills) => (PUNTOS_PUESTO[puesto] || 0) + kills * PUNTOS_KILL

// ---------- Posiciones medidas sobre las plantillas (se escalan solas) ----------
// Base de la plantilla MAPAS (1932x1932 px)
const BASE = 1932

// Plantilla PARTICIPANTES (1254x1254 px): centro de cada recuadro (12, en orden de registro)
const BASE_PARTICIPANTES = 1254
const COLS_X = [181, 479, 776, 1075]
const FILAS_Y = [497, 755, 1012]
const CENTROS_X = FILAS_Y.flatMap(y => COLS_X.map(x => ({ x, y })))
const TAM_LOGO = 180

// ---------- Persistencia por grupo ----------
const keyOf = value => String(value).replace(/[^\w-]/g, '_')
const stateFile = group => path.join(DATA_DIR, `${keyOf(group)}.json`)
const estadoVacio = () => ({ activo: false, salaActual: 1, totalSalas: 6, equipos: {}, resultados: {} })
function load(group) {
  try { return JSON.parse(fs.readFileSync(stateFile(group), 'utf8')) } catch {
    return estadoVacio()
  }
}
const save = (group, state) => fs.writeFileSync(stateFile(group), JSON.stringify(state, null, 2))

// Borra todos los logos guardados de un grupo
function borrarLogosGrupo(group) {
  const prefijo = `${keyOf(group)}_`
  try {
    for (const f of fs.readdirSync(LOGO_DIR)) {
      if (f.startsWith(prefijo)) { try { fs.unlinkSync(path.join(LOGO_DIR, f)) } catch {} }
    }
  } catch {}
}

// ---------- Cola por grupo (evita que mensajes simultáneos se pisen el estado) ----------
const colas = new Map()
function enCola(group, fn) {
  const previa = colas.get(group) || Promise.resolve()
  const actual = previa.catch(() => {}).then(fn)
  colas.set(group, actual)
  actual.catch(() => {}).finally(() => { if (colas.get(group) === actual) colas.delete(group) })
  return actual
}

// ---------- Utilidades ----------
// ID del equipo a partir del nombre (ignora mayúsculas, tildes y espacios extra).
// Lleva prefijo "t" para que nunca sea una clave numérica (JS reordenaría esas claves).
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

const EXT_IMAGEN = /\.(jpe?g|png|webp|gif|bmp|tiff?|avif|heic|heif)$/i

// Datos del adjunto: sirve para fotos y para documentos (incluso con caption)
// Devuelve el contenido real del adjunto, desenvolviendo documentos con caption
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

// Texto (caption) que acompaña al adjunto, sin el comando: sirve para sacar el nombre del equipo
function captionAdjunto(m) {
  const media = contenidoAdjunto(m)
  return String(media.caption || m.text || '').replace(/^\s*[.!#/]?scrim1?\s*/i, '').trim()
}

function hojaEquipos(state) {
  const filas = Object.values(state.equipos).map((equipo, i) => {
    let nombre = String(equipo.nombre)
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(nombre)) nombre = `'${nombre}`
    return `${i + 1};"${nombre.replace(/"/g, '""')}"`
  })
  return Buffer.from('\ufeffN.º;Equipo\r\n' + filas.join('\r\n') + '\r\n', 'utf8')
}

// Descarga directa con Baileys (último recurso, sirve para documentos)
// Nombres posibles del paquete Baileys: primero los que aparecen en el package.json del bot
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
      if (!/Cannot find (package|module)/i.test(String(e?.message))) console.log(`[scrim] descarga con ${pkg} falló:`, e?.message)
    }
  }
  return null
}

// Busca el logo en el mensaje o en el mensaje al que se responde.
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
    console.log('[scrim] adjunto detectado:', { mtype: q.mtype, mime, nombre, tipo, mediaKey: Boolean(media.mediaKey), url: Boolean(media.url || media.directPath) })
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
      } catch (e) { console.log('[scrim] falló un intento de descarga:', e?.message) }
    }
    if (buffer?.length) return { found, buffer }
    console.log('[scrim] encontré el adjunto pero no pude descargarlo. mtype:', q.mtype, '| mime:', mime, '| nombre:', nombre)
  }
  if (!found) console.log('[scrim] no encontré imagen. mtype:', m.mtype, '| adjunto:', infoAdjunto(m), '| citado:', m.quoted?.mtype)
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

// ---------- Imágenes (sharp) ----------
async function guardarLogo(buffer, file) {
  // Normaliza a PNG cuadrado 512x512 con fondo transparente
  await sharp(buffer).rotate()
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toFile(file)
}

async function logoRedondo(file, size) {
  const mask = Buffer.from(`<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`)
  return sharp(file).resize(size, size, { fit: 'cover' })
    .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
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

// ---- Plantilla de .tabla (XDUCKS): medida sobre 1024 px de ancho (se escala sola) ----
const BASE_TABLA = 1024
const TABLA_FILA_Y0 = 833     // centro vertical de la fila 1
const TABLA_FILA_PASO = 43.45 // distancia entre filas
const TABLA_NOMBRE_X = 309    // centro de la columna EQUIPO
const TABLA_SALAS_X = [541, 642, 743, 843] // centros de S1, S2, S3, S4
const TABLA_TOT_X = 946       // centro de la columna TOT

async function imagenTablaPlantilla(state) {
  const rows = totales(state).slice(0, MAX_EQUIPOS)
  const base = await sharp(plantillaTabla()).png().toBuffer()
  const { width, height } = await sharp(base).metadata()
  const celda = (x, y, texto, color, size) =>
    `<text x="${x}" y="${y}" text-anchor="middle" fill="${color}" font-family="Arial,sans-serif" font-size="${size}" font-weight="700">${texto}</text>`
  const filas = rows.map((r, i) => {
    const y = TABLA_FILA_Y0 + i * TABLA_FILA_PASO + 8
    const salas = TABLA_SALAS_X.map((x, s) => {
      const res = state.resultados[s + 1]?.[r.id] // puntos de esa sala (vacío si aún no se juega)
      return res ? celda(x, y, res.puntos, '#ffffff', 24) : ''
    }).join('')
    return celda(TABLA_NOMBRE_X, y, fit(String(r.nombre).toUpperCase(), 22), '#ffffff', 22) +
      salas + celda(TABLA_TOT_X, y, r.puntos, '#ffc400', 26)
  }).join('')
  const svg = Buffer.from(`<svg width="${width}" height="${height}" viewBox="0 0 ${BASE_TABLA} ${(BASE_TABLA * height) / width}" xmlns="http://www.w3.org/2000/svg">${filas}</svg>`)
  return sharp(base).composite([{ input: svg, left: 0, top: 0 }]).png().toBuffer()
}

// ---- Plantilla GANADOR: un solo recuadro, medido sobre 1254 px (se escala solo) ----
const BASE_GANADORES = 1254
const RECUADRO_GANADOR = { cx: 628, cy: 810, size: 480 } // centro del recuadro y tamaño del logo

async function imagenGanadores(state) {
  const ganador = totales(state)[0]
  const base = await sharp(plantillaGanadores()).png().toBuffer()
  const { width } = await sharp(base).metadata()
  const k = width / BASE_GANADORES
  const size = Math.round(RECUADRO_GANADOR.size * k)
  const composites = []
  if (ganador) {
    try {
      composites.push({
        input: await logoCuadrado(ganador.logo, size),
        left: Math.round(RECUADRO_GANADOR.cx * k - size / 2),
        top: Math.round(RECUADRO_GANADOR.cy * k - size / 2)
      })
    } catch {}
  }
  return sharp(base).composite(composites).png().toBuffer()
}

async function imagenParticipantes(state) {
  const equipos = Object.values(state.equipos).slice(0, CENTROS_X.length) // orden de registro
  const base = await sharp(plantillaParticipantes()).png().toBuffer()
  const { width } = await sharp(base).metadata()
  const k = width / BASE_PARTICIPANTES
  const size = Math.round(TAM_LOGO * k)
  const composites = []
  for (let i = 0; i < equipos.length; i++) {
    const { x, y } = CENTROS_X[i]
    try {
      composites.push({
        input: await logoCuadrado(equipos[i].logo, size),
        left: Math.round(x * k - size / 2),
        top: Math.round(y * k - size / 2)
      })
    } catch {}
  }
  return sharp(base).composite(composites).png().toBuffer()
}

// ---- Plantilla GANAMOS: recuadro medido sobre 2000x2000 px (se escala solo) ----
const BASE_GANAMOS = 2000
const RECUADRO_GANAMOS = { x: 768, y: 971, w: 464, h: 464 }

async function imagenGanamos(equipo) {
  const base = await sharp(plantillaGanamos()).png().toBuffer()
  const { width } = await sharp(base).metadata()
  const k = width / BASE_GANAMOS
  const r = RECUADRO_GANAMOS
  return sharp(base).composite([{
    input: await logoCuadrado(equipo.logo, Math.round(r.w * k)),
    left: Math.round(r.x * k),
    top: Math.round(r.y * k)
  }]).png().toBuffer()
}

// ---- Plantilla MAPAS: medida sobre 1932x1932 px (se escala sola) ----
// Orden de las salas: 1.ª Bermuda (centro), 2.ª Purgatorio (izquierda), 3.ª Kalahari (derecha)
const MAPAS = [
  { nombre: 'Bermuda',    cx: 976,  cy: 1150 },
  { nombre: 'Purgatorio', cx: 448,  cy: 1150 },
  { nombre: 'Kalahari',   cx: 1474, cy: 1150 }
]
const TAM_LOGO_MAPA = 340

// Equipo que hizo booyah (puesto 1) en la sala n
function ganadorDeSala(state, n) {
  const sala = state.resultados[n] || {}
  const id = Object.keys(sala).find(id => sala[id].puesto === 1)
  return id ? state.equipos[id] : null
}

// Pone el logo del ganador de cada sala (1 a 3) en el recuadro de su mapa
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
        input: await logoCuadrado(equipo.logo, size),
        left: Math.round(MAPAS[n - 1].cx * k - size / 2),
        top: Math.round(MAPAS[n - 1].cy * k - size / 2)
      })
    } catch {}
  }
  return sharp(base).composite(composites).png().toBuffer()
}

// ---------- Comandos ----------
async function ejecutar(m, { conn, args, command, isAdmin, isOwner }) {
  const group = m.chat
  const sender = conn.decodeJid(m.sender)

  // ---- Permisos: .scrim1 lo puede usar cualquiera; el resto solo usuarios autorizados ----
  const soloDigitos = valor => String(valor || '').replace(/[:@].*$/, '').replace(/\D/g, '')
  const idsQuienEscribe = [...new Set([m.sender, m.key?.participant, m.key?.participantAlt, m.key?.participantPn, m.senderLid, m.senderPn]
    .map(soloDigitos).filter(Boolean))]
  const permitidos = (global.scrimUsers || []).map(soloDigitos).filter(Boolean)
  const autorizado = Boolean(isOwner) || idsQuienEscribe.some(id => permitidos.includes(id))
  if (!autorizado && command !== 'scrim1') {
    return m.reply(`⛔ No tienes permiso para usar los comandos del scrim.\n\nTu ID: ${idsQuienEscribe.join(' / ') || 'desconocido'}\nUn owner debe agregarlo en config.js → global.scrimUsers`)
  }
  // Los no autorizados solo llegan hasta aquí con .scrim1 y no tienen privilegios de admin
  const admin = autorizado

  const state = load(group) // se lee dentro de la cola: siempre ve lo último guardado
  const sendImage = (image, caption = '') => conn.sendMessage(m.chat, { image, caption })
  const enviarHoja = async () => {
    if (!state.creador) {
      return m.reply('No se guardó el creador de este scrim antiguo, así que no puedo enviarle la hoja. Los scrims nuevos sí guardan al creador.')
    }
    try {
      await conn.sendMessage(state.creador, {
        document: hojaEquipos(state),
        mimetype: 'text/csv',
        fileName: 'equipos-scrim.csv',
        caption: 'Equipos registrados en el scrim. Puedes abrir esta hoja en Excel.'
      })
    } catch (error) {
      console.error('[scrim] No se pudo enviar la hoja al creador:', error)
      return m.reply('⚠️ No pude enviar la hoja por privado al creador. Comprueba que pueda recibir mensajes del bot y reintenta con .hojascrim.')
    }
    return m.reply('📋 La hoja de equipos se envió por privado al creador del scrim.')
  }

  // Cierra la sala actual: texto de la sala + imagen total, y pasa a la siguiente (o termina el scrim)
  const reaccionar = emoji => conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {})

  // auto = true (viene de .puntos): solo reacción 👍 + lista en texto, sin imagen ni aviso de siguiente sala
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
        const t = totales(state).slice(0, 3)
        await sendImage(await imagenGanadores(state),
          '🏆 GANADORES\n' + t.map((e, i) => `${['🥇', '🥈', '🥉'][i]} ${e.nombre} — ${e.puntos} pts`).join('\n'))
      }
    } else {
      state.salaActual = n + 1
      save(group, state)
      if (!auto) await m.reply(`➡️ Ahora se juega la *${nombreSala(state.salaActual).toLowerCase()}*. Envíen .puntos con una línea por equipo: <n.º>. <equipo> <puesto> <kills>`)
    }
  }

  try {
    switch (command) {
      // .scrimversion — comprueba que el plugin cargado es el correcto
      case 'scrimversion': {
        const plantillas = ['participantes', 'ganadores', 'tabla', 'ganamos', 'mapas']
          .map(t => `${buscarPlantilla(t) ? '✅' : '❌'} ${rutaPlantilla(t)}`)
          .join('\n')
        return m.reply(
          `🧩 *Scrim Free Fire*\n` +
          `Versión: *${SCRIM_VERSION}* (${SCRIM_FECHA})\n` +
          `Scrim activo en este grupo: ${state.activo ? `sí (sala ${state.salaActual}/${state.totalSalas})` : 'no'}\n` +
          `Equipos registrados: ${Object.keys(state.equipos).length}/${MAX_EQUIPOS}\n` +
          `Datos de este grupo: ${path.resolve(stateFile(group))}\n` +
          `Personas autorizadas en config: ${permitidos.length}\n\n` +
          `*Plantillas encontradas*\n${plantillas}`
        )
      }

      // .iniciarscrim <salas>  (admin) — solo si no hay un scrim activo en este grupo
      case 'iniciarscrim': {
        if (!admin) return m.reply('Solo los admins pueden iniciar el scrim.')
        if (state.activo) {
          return m.reply('⚠️ Ya hay un scrim activo en este grupo. Solo se permite uno a la vez.\nUsa *.finscrim* para terminarlo y luego *.iniciarscrim* para abrir uno nuevo.')
        }
        const total = Math.min(Math.max(parseInt(args[0]) || 6, 1), 20)
        borrarLogosGrupo(group) // limpia logos del scrim anterior de ESTE grupo
        save(group, { activo: true, salaActual: 1, totalSalas: total, equipos: {}, resultados: {}, creador: sender })
        return m.reply(`🔥 *SCRIM FREE FIRE iniciado* (${total} salas)\n\nPara registrar un equipo envía su *logo* con el texto:\n.scrim1 Nombre del equipo\n\nPuede registrarlos una sola persona o cada equipo por separado (máx. ${MAX_EQUIPOS}). Al completar el registro enviaré una hoja de equipos por privado al creador.`)
      }

      // imagen adjunta + ".scrim1 Nombre del equipo"  (lo puede usar cualquier integrante)
      case 'scrim1': {
        if (!state.activo) return m.reply('No hay un scrim activo en este grupo. Un admin debe usar .iniciarscrim.')
        if (Object.keys(state.resultados).length) return m.reply('El scrim ya empezó, ya no se pueden registrar equipos.')
        let nombre = args.join(' ').trim()
        if (!nombre) nombre = captionAdjunto(m) // documentos con caption: el bot a veces no pasa los args
        const { found, buffer: image } = await getImage(conn, m)
        if (!nombre || !found) return m.reply('Formato incorrecto. Envía el *logo* (como foto o como archivo) con el texto:\n.scrim1 Nombre del equipo')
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
        if (esNuevo && Object.keys(state.equipos).length === MAX_EQUIPOS) await enviarHoja()
        if (esNuevo && Object.keys(state.equipos).length === MAX_EQUIPOS && plantillaParticipantes()) {
          await sendImage(await imagenParticipantes(state), '🔥 Estos son los 12 participantes del scrim')
        }
        return
      }

      case 'hojascrim': {
        if (!Object.keys(state.equipos).length) return m.reply('Aún no hay equipos registrados.')
        return enviarHoja()
      }

      // .quitarequipo <nombre>  (admin, solo antes de que empiece)
      case 'quitarequipo': {
        if (!admin) return m.reply('Solo los admins pueden quitar equipos.')
        if (!state.activo) return m.reply('No hay un scrim activo en este grupo.')
        if (Object.keys(state.resultados).length) return m.reply('El scrim ya empezó, no se pueden quitar equipos.')
        const nombre = args.join(' ').trim()
        if (!nombre) return m.reply('Usa: .quitarequipo Nombre del equipo')
        const id = teamKey(nombre)
        const eq = state.equipos[id]
        if (!eq) return m.reply(`No encontré el equipo *${nombre}*.`)
        try { fs.unlinkSync(eq.logo) } catch {}
        delete state.equipos[id]
        save(group, state)
        return m.reply(`🗑️ Equipo *${eq.nombre}* eliminado (${Object.keys(state.equipos).length}/${MAX_EQUIPOS}).`)
      }

      // .puntos  (una línea por equipo: "<n.º>. <equipo> <puesto> <kills>" o "<n.º o nombre> <puesto> <kills>")
      case 'puntos': {
        if (!state.activo) return m.reply('No hay un scrim activo en este grupo.')
        const ids = Object.keys(state.equipos) // mismo orden que .equipos

        // Texto completo del mensaje (conserva los saltos de línea) sin el comando
        const crudo = String(m.text || args.join(' ')).replace(/^\s*[.!#/]?puntos\s*/i, '')
        // Cada equipo va en su propia línea o separado por "/"
        const lineas = crudo.split(/[\n/]+/).map(l => l.trim()).filter(Boolean)
        const ayuda = 'Pega la lista de participantes, una línea por equipo:\n<n.º>. <equipo> <puesto> <kills>\n\n' +
          '.puntos\n1. Team Liquid 1 3\n2. T1 2 5\n3. Fnatic 3 6\n\n' +
          'También funciona el formato corto: .puntos\n1 3 8\n2 1 12\n\nMira los números con .equipos'
        if (!lineas.length) return m.reply(ayuda)

        const errores = []
        const entradas = [] // { id, puesto, kills }
        const vistos = new Set()

        lineas.forEach((linea, i) => {
          // Quita la numeración de la lista ("1. ", "2) ") y la guarda como n.º de equipo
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
            if (!id && numLista) id = ids[numLista - 1] // el nombre no coincidió: usa el n.º de la lista
          }
          if (!id) return errores.push(`${pre}: no encontré el equipo "${ref}".`)

          if (state.equipos[id].owner !== sender && !admin) {
            return errores.push(`${pre}: el equipo *${state.equipos[id].nombre}* no lo registraste tú.`)
          }
          if (vistos.has(id)) return errores.push(`${pre}: el equipo *${state.equipos[id].nombre}* está repetido en el mensaje.`)
          vistos.add(id)
          entradas.push({ id, puesto, kills })
        })

        // Simula cómo quedaría la sala y revisa puestos repetidos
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

        // Todo o nada: si hay algún error no se guarda nada
        if (errores.length) {
          return m.reply(`❌ No se guardó nada. Corrige esto y reenvía el mensaje completo:\n\n${errores.join('\n')}`)
        }

        state.resultados[state.salaActual] = candidata
        save(group, state)

        // Lista completa de la sala tal como queda (ordenada por puesto)
        const registrados = Object.entries(candidata)
          .map(([id, r]) => ({ nombre: state.equipos[id].nombre, ...r }))
          .sort((a, b) => a.puesto - b.puesto)
        const pendientes = ids.filter(id => !candidata[id]).map(id => state.equipos[id].nombre)

        // Sala completa enviada por un admin: se cierra sola y se pasa a la siguiente
        if (!pendientes.length && admin) return cerrarSala(true)

        let texto = `📋 *${nombreSala(state.salaActual)} — así va la lista*\n` +
          registrados.map(f => `${f.puesto}. ${f.nombre} — ${f.kills} kills = *${f.puntos} pts*`).join('\n')
        texto += pendientes.length
          ? `\n\n⏳ Faltan (${pendientes.length}): ${pendientes.join(', ')}`
          : '\n\n✅ Todos los equipos tienen puntos. Un admin puede usar .cerrarsala.'
        return m.reply(texto)
      }

      // .borrarsala [n | todas] (admin) — elimina los resultados de una sala o de todas
      case 'borrarsala': {
        if (!admin) return m.reply('Solo los admins pueden borrar resultados.')
        if (!Object.keys(state.equipos).length) return m.reply('No hay equipos registrados en este grupo.')

        const arg = String(args[0] || '').toLowerCase()

        // Borrar TODOS los resultados
        if (['todas', 'todo', 'todos'].includes(arg)) {
          if (!Object.keys(state.resultados).length) return m.reply('No hay resultados guardados.')
          state.resultados = {}
          state.salaActual = 1
          state.activo = true
          save(group, state)
          return m.reply('🗑️ Se borraron *todos* los resultados. Los equipos siguen registrados.\n➡️ Vuelve a empezar por la *primera sala* con .puntos')
        }

        const jugadas = Object.keys(state.resultados).map(Number)
        if (!jugadas.length) return m.reply('No hay resultados guardados.')
        const ultima = Math.max(...jugadas)
        const n = arg ? parseInt(arg) : ultima
        if (!Number.isInteger(n) || n < 1) return m.reply('Usa:\n.borrarsala → borra la última sala con resultados\n.borrarsala 2 → borra la sala 2\n.borrarsala todas → borra todo')
        if (!state.resultados[n]) return m.reply(`La ${nombreSala(n).toLowerCase()} no tiene resultados guardados.`)
        if (n !== ultima) {
          return m.reply(`Solo se puede borrar desde la última sala con resultados (la ${nombreSala(ultima).toLowerCase()}).\nBorra primero esa, o usa *.borrarsala todas*.`)
        }

        delete state.resultados[n]
        state.salaActual = n
        state.activo = true // por si el scrim ya había terminado al cerrar la última sala
        save(group, state)
        return m.reply(`🗑️ Resultados de la *${nombreSala(n).toLowerCase()}* eliminados.\n➡️ Envía de nuevo .puntos para la ${nombreSala(n).toLowerCase()}.`)
      }

      // admin: cierra la sala -> texto con puntos + imagen total
      case 'cerrarsala': {
        if (!admin) return m.reply('Solo los admins pueden cerrar la sala.')
        if (!state.activo) return m.reply('No hay un scrim activo en este grupo.')
        return cerrarSala()
      }

      case 'tabla': {
        if (!Object.keys(state.resultados).length) return m.reply('Aún no hay resultados.')
        const tieneTabla = Boolean(plantillaTabla())
        if (!tieneTabla) await m.reply(`⚠️ No encontré la plantilla de la tabla. Debe estar en:\n${rutaPlantilla('tabla')}\nTe muestro la tabla genérica.`)
        const imagen = tieneTabla ? await imagenTablaPlantilla(state) : await imagenTotal(state)
        return sendImage(imagen, 'Puntuación total')
      }

      // .equipos — lista en texto de los equipos registrados
      case 'equipos': {
        const lista = Object.values(state.equipos)
        if (!lista.length) return m.reply('Aún no hay equipos registrados.')
        return m.reply(`*Equipos registrados (${lista.length}/${MAX_EQUIPOS})*\n` + lista.map((e, i) => `${i + 1}. ${e.nombre}`).join('\n'))
      }

      case 'participantes': {
        if (!Object.keys(state.equipos).length) return m.reply('Aún no hay equipos registrados.')
        if (!plantillaParticipantes()) return m.reply(`Falta la plantilla de participantes. Debe estar en:\n${rutaPlantilla('participantes')}`)
        return sendImage(await imagenParticipantes(state), `Participantes: ${Object.keys(state.equipos).length}/${MAX_EQUIPOS}`)
      }

      case 'ganadores': {
        if (!Object.keys(state.resultados).length) return m.reply('Aún no hay resultados.')
        if (!plantillaGanadores()) return m.reply(`Falta la plantilla de ganadores. Debe estar en:\n${rutaPlantilla('ganadores')}`)
        return sendImage(await imagenGanadores(state), '🏆 GANADORES')
      }

      // .ganamos [nombre] — flyer con el logo del equipo ganador (el líder de la tabla, o el equipo indicado)
      case 'ganamos': {
        if (!Object.keys(state.resultados).length) return m.reply('Aún no hay resultados.')
        if (!plantillaGanamos()) return m.reply(`Falta la plantilla de ganamos. Debe estar en:\n${rutaPlantilla('ganamos')}`)
        const nombre = args.join(' ').trim()
        const ranking = totales(state)
        const equipo = nombre ? ranking.find(e => teamKey(e.nombre) === teamKey(nombre)) : ranking[0]
        if (!equipo) return m.reply(`No encontré el equipo *${nombre}*.`)
        return sendImage(await imagenGanamos(equipo), `🏆 ¡GANAMOS! ${equipo.nombre} — ${equipo.puntos} pts`)
      }

      // .mapas — flyer con el ganador de cada mapa (solo cuando las 3 salas ya tienen ganador)
      // 1.ª sala = Bermuda, 2.ª = Purgatorio, 3.ª = Kalahari
      case 'mapas': {
        const faltan = MAPAS.map((_, i) => i + 1).filter(n => !ganadorDeSala(state, n))
        if (faltan.length) {
          return m.reply('⏳ Aún no se puede enviar el flyer de mapas. Faltan los resultados de: ' +
            faltan.map(n => `${nombreSala(n).toLowerCase()} (${MAPAS[n - 1].nombre})`).join(', ') + '.')
        }
        if (!plantillaMapas()) return m.reply(`Falta la plantilla de mapas. Debe estar en:\n${rutaPlantilla('mapas')}`)
        return sendImage(await imagenMapas(state),
          '🗺️ *Ganadores por mapa*\n' + MAPAS.map((mp, i) => `${mp.nombre}: ${ganadorDeSala(state, i + 1).nombre}`).join('\n'))
      }

      // .sorteosalas <n> (admin) — elige n equipos distintos, uno por sala, que donan la sala
      case 'sorteosalas': {
        if (!admin) return m.reply('Solo los admins pueden sortear las salas.')
        const lista = Object.values(state.equipos)
        if (!lista.length) return m.reply('Aún no hay equipos registrados.')
        const n = args[0] === undefined ? state.totalSalas : Number(args[0])
        if (!Number.isInteger(n) || n < 1) return m.reply('Usa: .sorteosalas <número de salas>\nEjemplo: .sorteosalas 4')
        if (n > lista.length) return m.reply(`Solo hay ${lista.length} equipos registrados, no se pueden sortear ${n} salas sin repetir equipos.`)
        // Mezcla Fisher-Yates y toma los primeros n: ningún equipo se repite
        const mezcla = [...lista]
        for (let i = mezcla.length - 1; i > 0; i--) {
          const j = crypto.randomInt(i + 1)
          ;[mezcla[i], mezcla[j]] = [mezcla[j], mezcla[i]]
        }
        const elegidos = mezcla.slice(0, n)
        return m.reply('🎲 *SORTEO DE SALAS*\n\n' +
          elegidos.map((e, i) => `🏠 ${nombreSala(i + 1)} → *${e.nombre}*`).join('\n'))
      }

      // .lista — envía los equipos en lista numerada, lista para copiar, escribir puesto y kills, y enviar con .puntos
      case 'lista':
      case 'listapuntos': {
        const lista = Object.values(state.equipos)
        if (!lista.length) return m.reply('Aún no hay equipos registrados.')
        await m.reply('📋 Copia el siguiente mensaje, escribe *.puntos* en la primera línea y, después de cada equipo, su *puesto* y sus *kills*. Ejemplo: 1. Team Liquid 1 3')
        // Sin ".puntos" arriba a propósito, para que el bot no lo tome como comando al enviarlo
        return m.reply(lista.map((e, i) => `${i + 1}. ${e.nombre} `).join('\n'))
      }

      // .menuscrim — menú con todos los comandos del scrim
      case 'menuscrim':
      case 'scrimmenu': {
        return m.reply([
          `🔥 *MENÚ SCRIM FREE FIRE* (v${SCRIM_VERSION})`,
          '',
          '*Preparar*',
          '• .iniciarscrim <salas> — abre un scrim nuevo (ej: .iniciarscrim 4)',
          '• .scrim1 <nombre> + logo — registra un equipo (lo puede usar cualquiera)',
          '• .quitarequipo <nombre> — elimina un equipo (antes de empezar)',
          '• .equipos — lista de equipos registrados',
          '• .hojascrim — reenvía la hoja de equipos al creador por privado',
          '• .participantes — flyer de participantes',
          '• .sorteosalas <n> — sortea los equipos que donan cada sala',
          '',
          '*Resultados*',
          '• .lista — envía los equipos en lista, lista para copiar y completar',
          '• .puntos — resultados de la sala (1. Equipo puesto kills)',
          '• .cerrarsala — cierra la sala y manda la puntuación total',
          '• .borrarsala [n | todas] — borra resultados para corregirlos',
          '',
          '*Tablas y flyers*',
          '• .tabla — tabla de puntuación',
          '• .ganadores — flyer de ganadores',
          '• .ganamos [equipo] — flyer GANAMOS',
          '• .mapas — flyer de ganadores por mapa',
          '',
          '*Otros*',
          '• .finscrim — termina el scrim',
          '• .scrimversion — versión y plantillas',
          '• .menuscrim — este menú'
        ].join('\n'))
      }

      case 'finscrim': {
        if (!admin) return m.reply('Solo los admins pueden finalizar el scrim.')
        if (!state.activo) return m.reply('No hay un scrim activo en este grupo.')
        state.activo = false
        save(group, state)
        return m.reply('Scrim finalizado. Puedes ver los resultados con .tabla o .ganadores, o abrir uno nuevo con .iniciarscrim.')
      }
    }
  } catch (error) {
    console.error('Error en scrim:', error)
    return m.reply('Ocurrió un error con el scrim. Inténtalo de nuevo en un momento.')
  }
}

// Cada grupo procesa sus mensajes de uno en uno; grupos distintos van en paralelo
const handler = (m, ctx) => enCola(m.chat, () => ejecutar(m, ctx))

handler.help = ['iniciarscrim <salas>', 'scrim1 <nombre del equipo> (con logo)', 'hojascrim', 'quitarequipo <nombre>', 'puntos (una línea por equipo: <n.º>. <equipo> <puesto> <kills>)', 'cerrarsala', 'borrarsala [n | todas]', 'tabla', 'equipos', 'participantes', 'ganadores', 'finscrim', 'scrimversion', 'ganamos', 'sorteosalas', 'mapas', 'lista', 'menuscrim']
handler.tags = ['game']
handler.command = ['iniciarscrim', 'scrim1', 'hojascrim', 'quitarequipo', 'puntos', 'cerrarsala', 'borrarsala', 'tabla', 'equipos', 'participantes', 'ganadores', 'finscrim', 'scrimversion', 'ganamos', 'sorteosalas', 'mapas', 'lista', 'listapuntos', 'menuscrim', 'scrimmenu']
handler.group = true

export default handler