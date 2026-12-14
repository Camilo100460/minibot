import axios from 'axios'

const CATALOGO = 'https://raw.githubusercontent.com/BrunoSobrino/TheMystic-Bot-MD/master/src/JSON/tebaklagu.json'
const TIEMPO = 60_000
const MAX_AUDIO_BYTES = 10 * 1024 * 1024
const juegosPorConexion = new WeakMap()

function juegos(conn) {
  if (!juegosPorConexion.has(conn)) juegosPorConexion.set(conn, new Map())
  return juegosPorConexion.get(conn)
}

function normalizar(texto) {
  return texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
}

function cancionValida(cancion) {
  if (typeof cancion?.jawaban !== 'string' || !cancion.jawaban.trim() || typeof cancion.link_song !== 'string') return false
  try {
    const url = new URL(cancion.link_song)
    return url.protocol === 'https:' && ['p.scdn.co', 'cdnt-preview.dzcdn.net'].includes(url.hostname)
  } catch {
    return false
  }
}

async function obtenerCancion() {
  const { data } = await axios.get(CATALOGO, { timeout: 15_000, maxContentLength: 1024 * 1024 })
  if (!Array.isArray(data)) throw new Error('El catálogo de canciones no tiene un formato válido')
  const disponibles = data.filter(cancionValida)
  if (!disponibles.length) throw new Error('El catálogo no contiene canciones válidas')

  for (let intento = 0; intento < 5 && disponibles.length; intento++) {
    const indice = Math.floor(Math.random() * disponibles.length)
    const [cancion] = disponibles.splice(indice, 1)
    try {
      const respuesta = await axios.get(cancion.link_song, {
        responseType: 'arraybuffer',
        timeout: 15_000,
        maxContentLength: MAX_AUDIO_BYTES
      })
      const audio = Buffer.from(respuesta.data)
      if (!audio.length) throw new Error('El audio está vacío')
      return { cancion, audio }
    } catch (error) {
      console.error('Error descargando una canción del juego:', error.message)
    }
  }
  throw new Error('No se pudo descargar ninguna canción del catálogo')
}

async function finalizarPorTiempo(conn, chat, partida) {
  const partidas = juegos(conn)
  if (partidas.get(chat) !== partida) return
  partidas.delete(chat)
  clearTimeout(partida.timer)
  try {
    await conn.sendMessage(chat, {
      text: `⏰ ¡Se acabó el tiempo!\n\n🎵 La respuesta era: *${partida.cancion.jawaban}*`
    }, { quoted: partida.mensaje })
  } catch (error) {
    console.error('Error notificando el fin del juego de canción:', error)
  }
}

const handler = async (m, { conn, usedPrefix, command }) => {
  const partidas = juegos(conn)
  const actual = partidas.get(m.chat)

  if (command === 'pista') {
    if (!actual) return m.reply('🎵 No hay una partida de canción en este chat.')
    if (!actual.vence) return m.reply('🎵 La partida todavía se está preparando.')
    if (Date.now() >= actual.vence) return finalizarPorTiempo(conn, m.chat, actual)
    const pista = actual.cancion.jawaban.replace(/[\p{L}\p{N}]+/gu, palabra =>
      [...palabra].map((letra, indice) => indice === 0 ? letra : '_').join('')
    )
    const artista = typeof actual.cancion.artist === 'string' && actual.cancion.artist.trim()
      ? `\n🎤 Artista: *${actual.cancion.artist.trim()}*`
      : ''
    return m.reply(`💡 Pista: *${pista}*${artista}`)
  }

  if (actual) return m.reply('🎵 Ya hay una partida de canción en este chat.')
  const partida = {}
  partidas.set(m.chat, partida)

  try {
    const { cancion, audio } = await obtenerCancion()
    partida.cancion = cancion
    partida.premio = Math.floor(Math.random() * 1501) + 500
    partida.mensaje = await conn.sendMessage(m.chat, {
      text: `🎵 *ADIVINA EL TÍTULO DE LA CANCIÓN* 🎵\n\n⏰ Tiempo: 60 segundos\n💡 Usa *${usedPrefix}pista* para obtener una pista\n🏆 Recompensa: ${partida.premio} XP\n\nResponde a este mensaje o al audio con el título de la canción.`
    }, { quoted: m })
    if (!partida.mensaje?.key?.id) throw new Error('No se recibió el identificador del mensaje del juego')
    const audioEnviado = await conn.sendMessage(m.chat, {
      audio,
      fileName: 'cancion.mp3',
      mimetype: 'audio/mpeg'
    }, { quoted: partida.mensaje })
    if (!audioEnviado?.key?.id) throw new Error('No se recibió el identificador del audio del juego')
    partida.audioId = audioEnviado.key.id
    partida.vence = Date.now() + TIEMPO
    partida.timer = setTimeout(() => finalizarPorTiempo(conn, m.chat, partida), TIEMPO)
    partida.timer.unref?.()
  } catch (error) {
    if (partidas.get(m.chat) === partida) partidas.delete(m.chat)
    console.error('Error iniciando el juego de canción:', error)
    return m.reply('❌ No se pudo iniciar el juego de canción. Inténtalo de nuevo más tarde.')
  }
}

handler.all = async (m, { conn }) => {
  const partidas = juegos(conn)
  const partida = partidas.get(m.chat)
  if (!partida?.vence || m.fromMe || !m.sender || !m.text) return
  const citado = m.quoted?.id || m.msg?.contextInfo?.stanzaId
  if (citado !== partida.mensaje.key.id && citado !== partida.audioId) return
  if (Date.now() >= partida.vence) return finalizarPorTiempo(conn, m.chat, partida)
  if (normalizar(m.text) !== normalizar(partida.cancion.jawaban)) return

  const usuario = global.db?.data?.users?.[m.sender]
  if (!usuario || !Number.isFinite(usuario.exp)) {
    console.error('No se pudo otorgar XP en el juego de canción:', m.sender)
    return m.reply('❌ No se pudo otorgar la recompensa. Inténtalo de nuevo.')
  }
  partidas.delete(m.chat)
  clearTimeout(partida.timer)
  usuario.exp += partida.premio
  return conn.sendMessage(m.chat, {
    text: `🎉 ¡Correcto! La canción era *${partida.cancion.jawaban}*.\n\n🏆 @${m.sender.split('@')[0]} gana *${partida.premio} XP*.`,
    mentions: [m.sender]
  }, { quoted: m })
}

handler.help = ['cancion', 'pista']
handler.tags = ['game']
handler.command = ['cancion', 'canción', 'pista']

export default handler
