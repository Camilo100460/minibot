/*
 * ===================== ELIMINATORIAS (8 equipos, 3 rondas) =====================
 *
 * Estructura (sale de la plantilla "ELIMINATORIAS - Los cruces"):
 *   Ronda 1: 4 llaves de 2 equipos (8 equipos)
 *   Ronda 2: 2 llaves (semifinales) con los 4 ganadores
 *   Ronda 3: 1 llave (final)
 *
 * Los equipos se sortean al completar el registro y se cruzan en ese orden:
 *   Llave 1 = equipos sorteados 1 y 2   (arriba izquierda)
 *   Llave 2 = equipos sorteados 3 y 4   (abajo izquierda)
 *   Llave 3 = equipos sorteados 5 y 6   (arriba derecha)
 *   Llave 4 = equipos sorteados 7 y 8   (abajo derecha)
 *   Semifinal 1 = ganadores de llave 1 y 2 | Semifinal 2 = ganadores de llave 3 y 4
 *   Final = ganadores de las dos semifinales
 *
 * FLUJO
 *   1. .ligaabrir
 *   2. .ligaequipo Nombre + logo (cualquier integrante; 8 equipos)
 *   3. Al completar los 8 equipos se sortean y anuncian los cruces. El creador
 *      recibe por privado una pregunta con botones por cada llave y ronda.
 *      .ligapregunta reanuda las preguntas si falló el envío.
 *   4. .ligafotos envía PARTICIPANTES y MACH DAY como documento.
 *      .ligasorteo vuelve a mezclar los cruces antes de guardar resultados.
 *      .ligacruces anuncia las llaves y sortea las salas.
 *   5. El creador selecciona los ganadores mediante botones por privado.
 *      Por cada llave avisa qué equipo avanzó (etiqueta a quien lo registró) y
 *      anuncia las llaves de la siguiente ronda con el sorteo de sala.
 *      Ronda 1 -> 4 valores | Semifinales -> 2 valores | Final -> 1 valor
 *   6. .ligacampeona envía CAMPEONA y ELIMINATORIAS (cuadro final).
 *   Extras: .ligareglas | .ligacuadro | .ligadeshacer
 *           .ligaquitar Nombre | .ligapregunta | .ligacerrar | .ligainfo
 *   Los nombres anteriores siguen disponibles como alias.
 *
 * SORTEO DE SALA
 *   - Si uno de los dos ya puso sala en una ronda anterior y el otro no, la pone el que NO ha puesto.
 *   - Si los dos ya pusieron (o ninguno ha puesto), se sortea al azar.
 *
 * PLANTILLAS (en la raíz del bot o en CARPETA_PLANTILLAS; sirve .jpeg, .jpg, .png o .webp)
 *   eliminatorias | champions | participantes8 | machday | reglas
 * ==============================================================================
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from '../lib/sharp.js'

const VERSION = '1.4.0'

// ---------- Rutas ----------
const DATA_DIR = './scrim-data'
const LOGO_DIR = path.join(DATA_DIR, 'logos')
const CARPETA_PLANTILLAS = '.'
const EXTENSIONES = ['.jpeg', '.jpg', '.png', '.webp']
// Nombre del archivo SIN extensión (si lo guardas con otro nombre, cámbialo aquí)
const PLANTILLAS = {
  cuadro: 'eliminatorias',
  campeona: 'champions',
  participantes: 'participantes8',
  machday: 'machday',
  reglas: 'reglas'
}
fs.mkdirSync(LOGO_DIR, { recursive: true })

function buscarPlantilla(tipo) {
  const carpeta = path.resolve(CARPETA_PLANTILLAS)
  const base = PLANTILLAS[tipo].toLowerCase()
  try {
    const f = fs.readdirSync(carpeta).find(n => {
      const ext = path.extname(n).toLowerCase()
      return EXTENSIONES.includes(ext) && path.basename(n, path.extname(n)).toLowerCase() === base
    })
    if (f) return path.join(carpeta, f)
  } catch {}
  console.log(`[llaves] no encontré la plantilla "${tipo}" (${PLANTILLAS[tipo]}.jpeg/.jpg/.png) en ${carpeta}`)
  return null
}
const nombrePlantilla = tipo => `${PLANTILLAS[tipo]}.jpeg (o .jpg / .png)`

const MAX_EQUIPOS = 8
const COMMAND_ALIASES = {
  ligaabrir: 'iniciarllaves',
  ligaequipo: 'ligaclk',
  ligapregunta: 'preguntarllaves',
  ligaquitar: 'quitarllave',
  ligafotos: 'presentacion',
  ligasorteo: 'sortearllaves',
  ligacruces: 'enfrentamientos',
  ligaganadores: 'llaves',
  ligacampeona: 'campeona',
  ligacuadro: 'cruces',
  ligadeshacer: 'borrarllaves',
  ligacerrar: 'finllaves',
  ligainfo: 'llavesversion',
  ligareglas: 'reglasliga',
  iniciarliga: 'iniciarllaves',
  inscribirequipoliga: 'ligaclk',
  preguntarganadoresliga: 'preguntarllaves',
  quitarequipoliga: 'quitarllave',
  presentacionliga: 'presentacion',
  sorteoliga: 'sortearllaves',
  enfrentamientosliga: 'enfrentamientos',
  resultadosliga: 'llaves',
  campeonaliga: 'campeona',
  cuadroliga: 'cruces',
  deshacerresultadoliga: 'borrarllaves',
  terminarliga: 'finllaves',
  versionliga: 'llavesversion'
}

// ---------- Estilo de los mensajes ----------
// Convierte letras y números a caracteres unicode "negrita" (A-Z, a-z, 0-9; lo demás queda igual)
const convertir = (texto, A, a, d) => [...String(texto)].map(c => {
  const code = c.codePointAt(0)
  if (code >= 65 && code <= 90) return String.fromCodePoint(A + code - 65)
  if (code >= 97 && code <= 122) return String.fromCodePoint(a + code - 97)
  if (code >= 48 && code <= 57) return String.fromCodePoint(d + code - 48)
  return c
}).join('')
const sans = t => convertir(t, 0x1D5D4, 0x1D5EE, 0x1D7EC)   // 𝗡𝗼𝗺𝗯𝗿𝗲 (nombres de equipos)
const serif = t => convertir(t, 0x1D400, 0x1D41A, 0x1D7CE)  // 𝐓𝐈𝐓𝐔𝐋𝐎 (subtítulos)

const cab = titulo => `⸻- 🦩 *${titulo}* -⸻`
const sub = texto => `⤷${serif(texto)} 💕`
const SEPARADOR = '⸻- 🦄 -⸻'
const aviso = texto => `${cab('AVISO')}\n\n${texto}`
const exito = texto => `${cab('ELIMINATORIAS')}\n\n${texto}`

// ---------- Posiciones medidas sobre las plantillas (se escalan solas según el ancho) ----------
// Si algún logo queda corrido, ajusta estos números.

// ELIMINATORIAS (cuadro): base 1848 px de ancho
const BASE_CUADRO = 1848
const TAM_EQUIPO = 205    // logos de la ronda 1 (recuadros exteriores)
const TAM_GANADOR = 195   // ganadores de la ronda 1 (recuadros interiores)
const TAM_FINALISTA = 265 // finalistas (recuadros grandes del centro)
const LLAVES_POS = [
  { a: { x: 324, y: 661 },   b: { x: 324, y: 958 },   w: { x: 590, y: 810 } },   // llave 1: arriba izquierda
  { a: { x: 324, y: 1454 },  b: { x: 324, y: 1750 },  w: { x: 590, y: 1600 } },  // llave 2: abajo izquierda
  { a: { x: 1524, y: 661 },  b: { x: 1524, y: 958 },  w: { x: 1261, y: 810 } },  // llave 3: arriba derecha
  { a: { x: 1524, y: 1454 }, b: { x: 1524, y: 1750 }, w: { x: 1261, y: 1600 } }  // llave 4: abajo derecha
]
const FINALISTAS_POS = [{ x: 750, y: 1224 }, { x: 1097, y: 1224 }] // semifinal 1 y 2

// CHAMPIONS (ganadora): base 1848 px, un solo recuadro grande
const BASE_CAMPEONA = 1848
const CAMPEONA_POS = { x: 925, y: 830, tam: 760 }

// PARTICIPANTES "Las mejores 8": base 1848 px, 4 columnas x 2 filas (orden de registro)
const BASE_PARTICIPANTES = 1848
const TAM_PARTICIPANTES = 300
const CENTROS_PARTICIPANTES = [
  { x: 305, y: 948 }, { x: 730, y: 941 }, { x: 1133, y: 941 }, { x: 1557, y: 934 },
  { x: 305, y: 1393 }, { x: 730, y: 1387 }, { x: 1133, y: 1387 }, { x: 1557, y: 1380 }
]

// MACH DAY: base 1080 px de ancho, 2 columnas x 4 filas (orden de registro: cada fila es una llave)
const BASE_MACHDAY = 1080
const TAM_MACHDAY = 225
const CENTROS_MACHDAY = [
  { x: 388, y: 819 },  { x: 690, y: 819 },
  { x: 388, y: 1078 }, { x: 690, y: 1078 },
  { x: 388, y: 1338 }, { x: 690, y: 1338 },
  { x: 388, y: 1603 }, { x: 690, y: 1603 }
]

// ---------- Persistencia por grupo ----------
const keyOf = value => String(value).replace(/[^\w-]/g, '_')
const stateFile = group => path.join(DATA_DIR, `llaves_${keyOf(group)}.json`)
const estadoVacio = () => ({ activo: false, ronda: 1, equipos: [], resultados: {}, salas: {} })
function load(group) {
  try { return { ...estadoVacio(), ...JSON.parse(fs.readFileSync(stateFile(group), 'utf8')) } } catch { return estadoVacio() }
}
const save = (group, state) => fs.writeFileSync(stateFile(group), JSON.stringify(state, null, 2))

function borrarLogosGrupo(group) {
  const prefijo = `llaves_${keyOf(group)}_`
  try {
    for (const f of fs.readdirSync(LOGO_DIR)) {
      if (f.startsWith(prefijo)) { try { fs.unlinkSync(path.join(LOGO_DIR, f)) } catch {} }
    }
  } catch {}
}

// ---------- Cola por grupo ----------
const colas = new Map()
function enCola(group, fn) {
  const previa = colas.get(group) || Promise.resolve()
  const actual = previa.catch(() => {}).then(fn)
  colas.set(group, actual)
  actual.catch(() => {}).finally(() => { if (colas.get(group) === actual) colas.delete(group) })
  return actual
}

// ---------- Lógica del cuadro ----------
const normalizarNombre = nombre => String(nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const teamKey = nombre => 't' + crypto.createHash('md5')
  .update(normalizarNombre(nombre))
  .digest('hex').slice(0, 10)

const chunk2 = arr => {
  const out = []
  for (let i = 0; i < arr.length; i += 2) out.push([arr[i] || null, arr[i + 1] || null])
  return out
}

function parejasDe(state, r) {
  if (r === 1) return chunk2(state.equipos)
  return chunk2(ganadoresDe(state, r - 1))
}

function ganadoresDe(state, r) {
  const res = state.resultados[r]
  if (!res) return []
  const parejas = parejasDe(state, r)
  return res.map((g, i) => parejas[i]?.[g - 1]).filter(Boolean)
}

const campeon = state => ganadoresDe(state, 3)[0] || null
const terminado = state => state.ronda > 3

const nombreRonda = r => (r === 1 ? 'Primera ronda' : r === 2 ? 'Semifinales' : 'Final')
const tituloResultado = r => (r === 1 ? 'RESULTADO PRIMERA RONDA' : r === 2 ? 'RESULTADO SEMIFINAL' : 'RESULTADO FINAL')
const etiquetaLlave = (r, i) => (r === 1 ? `Llave ${i + 1}` : r === 2 ? `Semifinal ${i + 1}` : 'Final')
const esperados = r => (r === 1 ? 4 : r === 2 ? 2 : 1)

// "@573001234567" a partir de un JID (sirve también con LID)
const mencion = jid => '@' + String(jid || '').split('@')[0].split(':')[0]

function esCreador(state, m, conn) {
  if (!state.creador) return false
  const creadorIds = state.creadorIds || [state.creador]
  const ids = [m.sender, m.key?.participant, m.key?.participantAlt, m.key?.participantPn,
    m.key?.remoteJidAlt, m.senderLid, m.senderPn].filter(Boolean).map(jid => conn.decodeJid(jid))
  return ids.some(id => creadorIds.includes(id))
}

// Sorteo de la sala de cada llave de la ronda r (se hace una sola vez y queda guardado).
//  - uno ya puso sala antes y el otro no -> pone el que NO ha puesto (motivo: 'regla')
//  - ambos pusieron, o ninguno -> al azar (motivo: 'sorteo')
function asignarSalas(state, r) {
  state.salas ||= {}
  if (state.salas[r]) return
  const donaron = new Set(
    Object.entries(state.salas).filter(([rr]) => Number(rr) < r).flatMap(([, lista]) => lista.map(s => s.id))
  )
  state.salas[r] = parejasDe(state, r).map(([a, b]) => {
    const aDono = donaron.has(a.id)
    const bDono = donaron.has(b.id)
    if (aDono && !bDono) return { id: b.id, motivo: 'regla' }
    if (bDono && !aDono) return { id: a.id, motivo: 'regla' }
    return { id: [a, b][crypto.randomInt(2)].id, motivo: 'sorteo' }
  })
}

function sortearEquipos(state) {
  for (let i = state.equipos.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[state.equipos[i], state.equipos[j]] = [state.equipos[j], state.equipos[i]]
  }
  state.salas = {}
  delete state.preguntas
}

async function preguntarGanador(group, state, conn) {
  if (!state.creador) {
    await conn.sendMessage(group, { text: aviso('Este torneo antiguo no tiene creador guardado. No puedo solicitar resultados por privado; inicia una nueva liga para registrar su creador.') })
    return
  }
  const r = state.ronda
  if (!state.preguntas || state.preguntas.ronda !== r) {
    state.preguntas = { ronda: r, respuestas: [] }
  }
  const i = state.preguntas.respuestas.length
  if (i >= esperados(r)) return aplicarPendientes(group, state, conn)
  const pareja = parejasDe(state, r)[i]
  if (!pareja?.[0] || !pareja?.[1]) throw new Error('No se pudo formar la llave para preguntar el resultado')
  const token = crypto.randomBytes(12).toString('hex')
  state.preguntas.token = token
  save(group, state)
  const grupoCodificado = Buffer.from(group).toString('base64url')
  try {
    await conn.sendButtonsLia(
      state.creador,
      `Liga del grupo ${group}\n${nombreRonda(r)} — ${etiquetaLlave(r, i)}\n\n¿Quién ganó?\n\n${pareja[0].nombre} vs ${pareja[1].nombre}`,
      'Selecciona el equipo ganador',
      pareja.map((equipo, indice) => ({
        text: equipo.nombre,
        id: `liga_ganador:${grupoCodificado}:${token}:${indice + 1}`
      }))
    )
  } catch (error) {
    console.error('[llaves] No se pudo enviar la pregunta por privado:', error)
    await conn.sendMessage(group, { text: aviso('No pude enviar las preguntas por privado al creador. El creador puede reintentar desde este grupo con .ligapregunta.') })
  }
}

async function aplicarPendientes(group, state, conn) {
  const m = {
    chat: group,
    sender: state.creador,
    key: {},
    text: '',
    reply: text => conn.sendMessage(group, { text })
  }
  return ejecutar(m, {
    conn,
    args: state.preguntas.respuestas.map(String),
    command: 'llaves',
    isOwner: true,
    desdeBoton: true
  })
}

// ---------- Adjuntos (logo) ----------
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

function captionAdjunto(m) {
  const media = contenidoAdjunto(m)
  return String(media.caption || m.text || '').replace(/^\s*[.!#/]?(?:ligaclk|inscribirequipoliga|ligaequipo)(?:\s+|$)/i, '').trim()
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
      for await (const c of stream) chunks.push(c)
      const buf = Buffer.concat(chunks)
      if (buf.length) return buf
    } catch (e) {
      if (!/Cannot find (package|module)/i.test(String(e?.message))) console.log(`[llaves] descarga con ${pkg} falló:`, e?.message)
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
      } catch (e) { console.log('[llaves] falló un intento de descarga:', e?.message) }
    }
    if (buffer?.length) return { found, buffer }
  }
  return { found, buffer: null }
}

// ---------- Imágenes (sharp) ----------
async function guardarLogo(buffer, file) {
  await sharp(buffer).rotate()
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toFile(file)
}

const logoCuadrado = (file, size) =>
  sharp(file).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()

// Pone cada logo sobre la plantilla. colocaciones = [{ equipo, x, y, tam }] medidas sobre baseAncho
async function componer(tipo, baseAncho, colocaciones) {
  const base = await sharp(buscarPlantilla(tipo)).png().toBuffer()
  const { width } = await sharp(base).metadata()
  const k = width / baseAncho
  const composites = []
  for (const { equipo, x, y, tam } of colocaciones) {
    if (!equipo?.logo) continue
    const size = Math.round(tam * k)
    try {
      composites.push({
        input: await logoCuadrado(equipo.logo, size),
        left: Math.round(x * k - size / 2),
        top: Math.round(y * k - size / 2)
      })
    } catch {}
  }
  return sharp(base).composite(composites).png().toBuffer()
}

function colocacionesCuadro(state) {
  const out = []
  const parejas1 = parejasDe(state, 1)
  for (let i = 0; i < LLAVES_POS.length; i++) {
    out.push({ equipo: parejas1[i]?.[0], ...LLAVES_POS[i].a, tam: TAM_EQUIPO })
    out.push({ equipo: parejas1[i]?.[1], ...LLAVES_POS[i].b, tam: TAM_EQUIPO })
  }
  const res1 = state.resultados[1]
  if (res1) {
    for (let i = 0; i < LLAVES_POS.length; i++) {
      out.push({ equipo: parejas1[i]?.[res1[i] - 1], ...LLAVES_POS[i].w, tam: TAM_GANADOR })
    }
  }
  const finalistas = ganadoresDe(state, 2)
  for (let i = 0; i < FINALISTAS_POS.length; i++) {
    out.push({ equipo: finalistas[i], ...FINALISTAS_POS[i], tam: TAM_FINALISTA })
  }
  return out
}

const imagenCuadro = state => componer('cuadro', BASE_CUADRO, colocacionesCuadro(state))
const imagenCampeona = state => componer('campeona', BASE_CAMPEONA, [{ equipo: campeon(state), ...CAMPEONA_POS }])
const imagenParticipantes = state => componer('participantes', BASE_PARTICIPANTES,
  state.equipos.slice(0, MAX_EQUIPOS).map((equipo, i) => ({ equipo, ...CENTROS_PARTICIPANTES[i], tam: TAM_PARTICIPANTES })))
const imagenMachDay = state => componer('machday', BASE_MACHDAY,
  state.equipos.slice(0, MAX_EQUIPOS).map((equipo, i) => ({ equipo, ...CENTROS_MACHDAY[i], tam: TAM_MACHDAY })))

// ---------- Comandos ----------
async function ejecutar(m, { conn, args, command, isOwner, desdeBoton = false }) {
  command = COMMAND_ALIASES[command] || command
  const group = m.chat
  const sender = conn.decodeJid(m.sender)

  // Permisos: owners y números/LID de global.scrimUsers (los mismos del scrim)
  const soloDigitos = valor => String(valor || '').replace(/[:@].*$/, '').replace(/\D/g, '')
  const idsQuienEscribe = [...new Set([m.sender, m.key?.participant, m.key?.participantAlt, m.key?.participantPn, m.senderLid, m.senderPn]
    .map(soloDigitos).filter(Boolean))]
  const permitidos = (global.scrimUsers || []).map(soloDigitos).filter(Boolean)
  const autorizado = Boolean(isOwner) || idsQuienEscribe.some(id => permitidos.includes(id))
  const state = load(group)
  const creador = esCreador(state, m, conn)
  if (!autorizado && command !== 'ligaclk' && !(creador && ['preguntarllaves', 'borrarllaves', 'llaves'].includes(command))) {
    return m.reply(aviso(`⛔ No tienes permiso para usar los comandos de las eliminatorias.\n\nTu ID: ${idsQuienEscribe.join(' / ') || 'desconocido'}\nUn owner debe agregarlo en config.js → global.scrimUsers`))
  }

  const unicos = jids => [...new Set(jids.filter(Boolean))]
  // Mensaje de texto que etiqueta a las personas indicadas
  const decir = (texto, jids = []) => conn.sendMessage(m.chat, { text: texto, mentions: unicos(jids) })
  // Imagen como DOCUMENTO: WhatsApp no la comprime, no pierde calidad
  const enviarDoc = (buffer, fileName, caption = '', jids = [], mimetype = 'image/png') =>
    conn.sendMessage(m.chat, { document: buffer, mimetype, fileName, caption, mentions: unicos(jids) })
  const reaccionar = emoji => conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {})
  const faltanPlantillas = tipos => tipos.filter(t => !buscarPlantilla(t))
  const avisoPlantillas = faltan => m.reply(aviso(`⚠️ Faltan plantillas. Guárdalas en la raíz del bot con estos nombres:\n${faltan.map(t => `-> ${nombrePlantilla(t)}`).join('\n')}`))

  // Anuncia las llaves de la ronda r en UN SOLO mensaje, etiqueta a quien registró cada equipo y sortea la sala
  const anunciarLlaves = async r => {
    asignarSalas(state, r)
    save(group, state)
    const parejas = parejasDe(state, r)

    const datos = i => {
      const [a, b] = parejas[i]
      const sala = state.salas[r][i]
      const dona = sala.id === a.id ? a : b
      const otro = dona === a ? b : a
      return { a, b, dona, otro, regla: sala.motivo === 'regla' }
    }

    // Final: formato propio
    if (r === 3) {
      const { a, b, dona, otro, regla } = datos(0)
      const texto =
        `${cab('MATCH DE LA FINAL')}\n\n` +
        `${sub('EQUIPOS')}\n\n` +
        `-> 🍧 ${sans(a.nombre)} › ${mencion(a.owner)}\n` +
        `   💗 *VS* 💗\n` +
        `-> 🦄 ${sans(b.nombre)} › ${mencion(b.owner)}\n\n` +
        `⊱_HOST / CREA SALA_ 🏠\n` +
        `-> 🎀 ${sans(dona.nombre)} (${mencion(dona.owner)}) ${regla ? '📌' : '🎲'}` +
        (regla ? `\n⊱_REGLA_ 📌 -> ${sans(otro.nombre)} ya puso sala antes` : '')
      return decir(texto, [a.owner, b.owner, dona.owner])
    }

    // Primera ronda y semifinales: todas las llaves en un solo mensaje
    const bloques = []
    const jids = []
    for (let i = 0; i < parejas.length; i++) {
      const { a, b, dona, otro, regla } = datos(i)
      jids.push(a.owner, b.owner, dona.owner)
      bloques.push(
        `🍧 *${etiquetaLlave(r, i).toUpperCase()}*\n` +
        `-> 🔴 ${sans(a.nombre)} (${mencion(a.owner)})\n` +
        `   💗 *VS* 💗\n` +
        `-> 🔵 ${sans(b.nombre)} (${mencion(b.owner)})\n` +
        `⊱_HOST_ 🏠 -> 🎀 *${dona.nombre}* (${mencion(dona.owner)}) ${regla ? '📌' : '🎲'}` +
        (regla ? `\n⊱_REGLA_ 📌 -> ${sans(otro.nombre)} ya puso sala antes` : '')
      )
    }
    const texto =
      `${cab(nombreRonda(r).toUpperCase())}\n\n` +
      `${sub('ENFRENTAMIENTOS')}\n\n\n` +
      bloques.join(`\n\n${SEPARADOR}\n\n`)
    return decir(texto, jids)
  }

  try {
    switch (command) {
      case 'llavesversion': {
        const plantillas = Object.keys(PLANTILLAS).map(t => `${buscarPlantilla(t) ? '✅' : '❌'} ${nombrePlantilla(t)}`).join('\n')
        return m.reply(
          `${cab('ELIMINATORIAS')}\n\n${sub('VERSIÓN')}\n\n` +
          `-> 🍧 Versión: *${VERSION}*\n` +
          `-> 🍧 Activas en este grupo: ${state.activo ? `sí (${nombreRonda(state.ronda)})` : 'no'}\n` +
          `-> 🍧 Equipos: ${state.equipos.length}/${MAX_EQUIPOS}\n\n` +
          `${SEPARADOR}\n\n${sub('PLANTILLAS')}\n\n${plantillas}`
        )
      }

      case 'iniciarllaves': {
        if (state.activo) {
          return m.reply(aviso('⚠️ Ya hay unas eliminatorias activas en este grupo.\nUsa *.ligacerrar* para terminarlas y luego *.ligaabrir*.'))
        }
        borrarLogosGrupo(group)
        const creadorIds = [...new Set([sender, m.key?.participant, m.key?.participantAlt, m.key?.participantPn, m.senderLid, m.senderPn]
          .filter(Boolean).map(jid => conn.decodeJid(jid)))]
        const creador = creadorIds.find(jid => /@s\.whatsapp\.net$/.test(jid)) || sender
        save(group, { ...estadoVacio_activo(), creador, creadorIds })
        return m.reply(
          `${cab('ELIMINATORIAS INICIADAS')}\n\n` +
          `${sub(`${MAX_EQUIPOS} EQUIPOS · ${MAX_EQUIPOS / 2} LLAVES`)}\n\n` +
          `🍧 Registra cada equipo enviando su *logo* con el texto:\n` +
          `-> *.ligaequipo Nombre del equipo*\n\n` +
          `⊱_RESPONSABLE_ 🎀\n` +
          `-> Quien envíe el logo queda como responsable del equipo (se le etiqueta en las llaves).\n\n` +
          `Al completar los 8 equipos se sortearán las llaves y recibirás las preguntas por privado.`
        )
      }

      case 'ligaclk': {
        if (!state.activo) return m.reply(aviso('No hay eliminatorias activas. Usa *.ligaabrir* primero.'))
        if (Object.keys(state.resultados).length) return m.reply(aviso('Las eliminatorias ya empezaron, no se pueden registrar equipos.'))
        let nombre = args.join(' ').trim()
        if (!nombre) nombre = captionAdjunto(m)
        const { found, buffer: image } = await getImage(conn, m)
        if (!nombre || !found) return m.reply(aviso('Formato incorrecto. Envía el *logo* (como foto o archivo) con el texto:\n*.ligaequipo Nombre del equipo*'))
        if (!image) return m.reply(aviso('No pude descargar el logo. Envíalo de nuevo como foto o archivo PNG/JPG.'))

        const id = teamKey(nombre)
        const existente = state.equipos.find(e => e.id === id)
        if (existente && existente.owner !== sender && !autorizado) {
          return m.reply(aviso('Este equipo ya fue registrado por otra persona. Solo su responsable o un autorizado puede actualizarlo.'))
        }
        if (!existente && state.equipos.length >= MAX_EQUIPOS) {
          return m.reply(aviso(`Ya se alcanzó el máximo de ${MAX_EQUIPOS} equipos.`))
        }
        const logo = path.join(LOGO_DIR, `llaves_${keyOf(group)}_${id}.png`)
        try { await guardarLogo(image, logo) } catch {
          return m.reply(aviso('No pude leer ese archivo como imagen. Usa un logo en PNG, JPG o WebP.'))
        }
        if (existente) {
          existente.nombre = nombre
          existente.logo = logo
        } else {
          state.equipos.push({ id, nombre, logo, owner: sender })
        }
        save(group, state)
        const duenio = existente?.owner || sender
        await decir(
          `${cab(existente ? 'EQUIPO ACTUALIZADO' : 'EQUIPO REGISTRADO')}\n\n` +
          `${sub(`${state.equipos.length}/${MAX_EQUIPOS}`)}\n\n` +
          `-> 🍧 ${sans(nombre)} › ${mencion(duenio)}\n\n` +
          `⊱_ESTADO_ ✅\n-> 🎀 *${existente ? 'Actualizado' : 'Registrado'}* 🔥`,
          [duenio]
        )
        if (!existente && state.equipos.length === MAX_EQUIPOS) {
          sortearEquipos(state)
          save(group, state)
          await m.reply(
            `${cab('LOS 8 EQUIPOS ESTÁN LISTOS')}\n\n` +
            `${sub('SIGUIENTES PASOS')}\n\n` +
            `-> 🍧 *.ligafotos* → plantillas de participantes y Mach Day\n` +
            `-> 🍧 Los cruces se sortearon automáticamente.\n` +
            `-> 🍧 El creador recibirá las preguntas por privado. 🔥`
          )
          await anunciarLlaves(1)
          await preguntarGanador(group, state, conn)
        }
        return
      }

      case 'quitarllave': {
        if (!state.activo) return m.reply(aviso('No hay eliminatorias activas.'))
        if (Object.keys(state.resultados).length) return m.reply(aviso('Las eliminatorias ya empezaron, no se pueden quitar equipos.'))
        const nombre = args.join(' ').trim()
        if (!nombre) return m.reply(aviso('Usa: *.ligaquitar Nombre del equipo*'))
        const id = teamKey(nombre)
        const idx = state.equipos.findIndex(e => e.id === id)
        if (idx < 0) return m.reply(aviso(`No encontré el equipo *${nombre}*.`))
        const [eq] = state.equipos.splice(idx, 1)
        try { fs.unlinkSync(eq.logo) } catch {}
        state.salas = {} // los cruces cambian: hay que volver a anunciar y sortear
        delete state.preguntas
        save(group, state)
        return m.reply(
          `${cab('EQUIPO ELIMINADO')}\n\n` +
          `${sub(`${state.equipos.length}/${MAX_EQUIPOS}`)}\n\n` +
          `-> 🗑️ ${sans(eq.nombre)}\n\n` +
          `⊱_ESTADO_ 🏠\n-> 🎀 *Eliminado de las llaves*`
        )
      }

      // Plantillas PARTICIPANTES y MACH DAY en un solo comando, como documento (sin perder calidad)
      case 'presentacion': {
        if (!state.equipos.length) return m.reply(aviso('Aún no hay equipos registrados.'))
        const faltan = faltanPlantillas(['participantes', 'machday'])
        if (faltan.length) return avisoPlantillas(faltan)
        await enviarDoc(await imagenParticipantes(state), 'participantes.png', `${cab('PARTICIPANTES')}\n\n${sub('LAS MEJORES 8')}\n\n🔥 Las mejores 8 confirmadas`)
        await enviarDoc(await imagenMachDay(state), 'mach-day.png', `${cab('MACH DAY')}\n\n${sub('ESTAMOS LISTAS')}\n\n💥 Mach Day — ¡Estamos listas!`)
        return
      }

      case 'sortearllaves': {
        if (!state.activo) return m.reply(aviso('No hay eliminatorias activas.'))
        if (Object.keys(state.resultados).length) return m.reply(aviso('Las eliminatorias ya empezaron, no se puede sortear.'))
        if (state.equipos.length < MAX_EQUIPOS) return m.reply(aviso(`Faltan equipos: ${state.equipos.length}/${MAX_EQUIPOS}.`))
        sortearEquipos(state)
        save(group, state)
        await anunciarLlaves(1)
        return preguntarGanador(group, state, conn)
      }

      case 'preguntarllaves': {
        if (!creador) return m.reply(aviso('Solo la persona que creó la liga puede solicitar las preguntas.'))
        if (!state.activo) return m.reply(aviso('No hay eliminatorias activas.'))
        if (state.equipos.length < MAX_EQUIPOS) return m.reply(aviso(`Faltan equipos: ${state.equipos.length}/${MAX_EQUIPOS}.`))
        return preguntarGanador(group, state, conn)
      }

      // Anuncia las llaves de la ronda actual (un solo mensaje, con etiquetas y sorteo de sala)
      case 'enfrentamientos': {
        if (!state.activo) return m.reply(aviso('No hay eliminatorias activas.'))
        if (state.equipos.length < MAX_EQUIPOS) return m.reply(aviso(`Faltan equipos: ${state.equipos.length}/${MAX_EQUIPOS}.`))
        if (terminado(state)) return m.reply(aviso('Las eliminatorias ya terminaron. Usa *.ligacampeona*.'))
        return anunciarLlaves(state.ronda)
      }

      // Cuadro actual como documento
      case 'cruces': {
        if (!state.equipos.length) return m.reply(aviso('Aún no hay equipos registrados.'))
        if (!buscarPlantilla('cuadro')) return avisoPlantillas(['cuadro'])
        return enviarDoc(await imagenCuadro(state), 'eliminatorias.png', `${cab('ELIMINATORIAS')}\n\n${sub('CUADRO ACTUAL')} ⚔️`)
      }

      case 'llaves': {
        if (!desdeBoton) return m.reply(aviso('Solo el creador puede registrar resultados mediante los botones enviados a su privado. Si no recibió la pregunta, puede usar *.ligapregunta* en este grupo.'))
        if (!state.activo) return m.reply(aviso('No hay eliminatorias activas en este grupo.'))
        if (state.equipos.length < MAX_EQUIPOS) return m.reply(aviso(`Faltan equipos por registrar: ${state.equipos.length}/${MAX_EQUIPOS}.`))
        const r = state.ronda
        const parejas = parejasDe(state, r)
        const n = esperados(r)
        if (args.length !== n || args.some(value => value !== '1' && value !== '2')) {
          throw new Error('Las respuestas guardadas de la ronda son inválidas')
        }
        const res = args.map(Number)

        state.resultados[r] = res
        state.ronda = r + 1
        delete state.preguntas
        if (r === 3) state.activo = false
        // la sala de esta ronda se asigna aquí si nunca se anunció (para que cuente en las reglas de sala)
        asignarSalas(state, r)
        save(group, state)

        if (r === 3) {
          const eq = parejas[0][res[0] - 1]
          return decir(
            `${cab('RESULTADO FINAL')}\n\n` +
            `${sub('CAMPEONAS')}\n\n` +
            `-> 👑 ${sans(eq.nombre)} › ${mencion(eq.owner)}\n\n` +
            `⊱_ESTADO_ 🏆\n` +
            `-> 🎀 *¡Campeonas de las Eliminatorias!* 🔥\n\n` +
            `Usa *.ligacampeona* para enviar las plantillas finales.`,
            [eq.owner]
          )
        }

        for (let i = 0; i < res.length; i++) {
          const eq = parejas[i][res[i] - 1]
          await decir(
            `${cab(tituloResultado(r))}\n\n` +
            `${sub(etiquetaLlave(r, i).toUpperCase())}\n\n` +
            `-> 👑 ${sans(eq.nombre)} › ${mencion(eq.owner)}\n\n` +
            `⊱_ESTADO_ 🏆\n` +
            `-> 🎀 *Avanzó a ${r === 1 ? 'Semifinales' : 'la Final'}* 🔥`,
            [eq.owner]
          )
        }
        await anunciarLlaves(r + 1)
        return preguntarGanador(group, state, conn)
      }

      // Plantillas CAMPEONA y ELIMINATORIAS (cuadro final) en un solo comando, como documento
      case 'campeona': {
        const c = campeon(state)
        if (!c) {
          const faltan = []
          for (let r = 1; r <= 3; r++) if (!state.resultados[r]) faltan.push(nombreRonda(r).toLowerCase())
          return m.reply(aviso(`⏳ Aún no hay campeona. Faltan los resultados de: ${faltan.join(', ')}.`))
        }
        const faltan = faltanPlantillas(['campeona', 'cuadro'])
        if (faltan.length) return avisoPlantillas(faltan)
        await enviarDoc(
          await imagenCampeona(state), 'campeona.png',
          `${cab('CAMPEONAS')}\n\n${sub('LAS MEJORES CHAMPIONS')}\n\n-> 👑 ${sans(c.nombre)} › ${mencion(c.owner)} 🏆`,
          [c.owner]
        )
        await enviarDoc(await imagenCuadro(state), 'eliminatorias.png', `${cab('ELIMINATORIAS')}\n\n${sub('CUADRO FINAL')} ⚔️`)
        return
      }

      // Reglas de liga (imagen original, sin recomprimir)
      case 'reglasliga': {
        const ruta = buscarPlantilla('reglas')
        if (!ruta) return avisoPlantillas(['reglas'])
        const ext = path.extname(ruta).toLowerCase()
        const mimetype = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
        return enviarDoc(fs.readFileSync(ruta), `reglas${ext}`, `${cab('REGLAS DE LIGA')}\n\n${sub('LEE CON ATENCIÓN')} 📜`, [], mimetype)
      }

      // Deshace la última ronda enviada
      case 'borrarllaves': {
        if (!creador) return m.reply(aviso('Solo la persona que creó la liga puede deshacer resultados.'))
        const jugadas = Object.keys(state.resultados).map(Number)
        if (!jugadas.length) return m.reply(aviso('No hay resultados guardados.'))
        const ultima = Math.max(...jugadas)
        delete state.resultados[ultima]
        delete state.preguntas
        delete state.salas?.[ultima + 1] // las llaves de la ronda siguiente se vuelven a armar y sortear
        state.ronda = ultima
        state.activo = true
        save(group, state)
        await m.reply(
          `${cab('RESULTADOS ELIMINADOS')}\n\n` +
          `${sub(nombreRonda(ultima).toUpperCase())}\n\n` +
          `-> 🗑️ Resultados de la *${nombreRonda(ultima).toLowerCase()}* eliminados.\n` +
          `⊱_SIGUIENTE_ 🏠\n-> 🎀 El creador recibirá las preguntas de nuevo por privado.`
        )
        return preguntarGanador(group, state, conn)
      }

      case 'finllaves': {
        if (!state.activo) return m.reply(aviso('No hay eliminatorias activas.'))
        state.activo = false
        delete state.preguntas
        save(group, state)
        return m.reply(
          `${cab('ELIMINATORIAS FINALIZADAS')}\n\n` +
          `⊱_ESTADO_ 🏆\n-> 🎀 Puedes abrir otras con *.ligaabrir*`
        )
      }
    }
  } catch (error) {
    console.error('Error en eliminatorias:', error)
    return m.reply(aviso('Ocurrió un error con las eliminatorias. Inténtalo de nuevo en un momento.'))
  }
}

const estadoVacio_activo = () => ({ ...estadoVacio(), activo: true })

const handler = (m, ctx) => enCola(m.chat, () => ejecutar(m, ctx))

handler.all = async (m, { conn }) => {
  const match = String(m.text || '').trim().match(/^liga_ganador:([A-Za-z0-9_-]+):([a-f0-9]{24}):([12])$/)
  if (!match || m.isGroup || m.key?.fromMe || !m.sender ||
      !/@(?:s\.whatsapp\.net|c\.us|lid)$/.test(m.chat || '')) return
  const group = Buffer.from(match[1], 'base64url').toString('utf8')
  if (!/^[\w.-]+@g\.us$/.test(group)) return
  return enCola(group, async () => {
    const state = load(group)
    const preguntas = state.preguntas
    if (!state.activo || !esCreador(state, m, conn) ||
        !preguntas || preguntas.ronda !== state.ronda || preguntas.token !== match[2] ||
        preguntas.respuestas.length >= esperados(state.ronda)) return
    preguntas.respuestas.push(Number(match[3]))
    delete preguntas.token
    save(group, state)
    await preguntarGanador(group, state, conn)
  })
}

handler.help = []
handler.tags = ['game']
handler.command = ['iniciarllaves', 'ligaclk', 'preguntarllaves', 'quitarllave', 'presentacion', 'sortearllaves', 'enfrentamientos', 'llaves', 'campeona', 'reglasliga', 'cruces', 'borrarllaves', 'finllaves', 'llavesversion', ...Object.keys(COMMAND_ALIASES)]
handler.group = true

export default handler