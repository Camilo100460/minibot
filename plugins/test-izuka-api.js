import axios from 'axios'

const API_URL = 'https://my.izuka-api.xyz/api/downloader/ytmp3'
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be'
])

function getYouTubeUrl(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return null
    if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null
    return url.href
  } catch {
    return null
  }
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const url = getYouTubeUrl(text?.trim())
  if (!url) {
    return conn.sendMessage(m.chat, {
      text: `Prueba Izuka API con un enlace de YouTube:\n${usedPrefix + command} https://www.youtube.com/watch?v=ID_DEL_VIDEO`
    }, { quoted: m })
  }

  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } }).catch(() => {})
  try {
    const { data } = await axios.get(API_URL, {
      params: { url },
      timeout: 60_000
    })
    const downloadUrl = data?.result?.download_url || data?.result?.download

    if (!data?.status || !downloadUrl) {
      throw new Error(data?.message || data?.result?.message || 'La API no devolvió un enlace de descarga.')
    }

    let parsedDownloadUrl
    try {
      parsedDownloadUrl = new URL(downloadUrl)
    } catch {
      throw new Error('La API respondió, pero devolvió un enlace de descarga no válido.')
    }
    if (!['http:', 'https:'].includes(parsedDownloadUrl.protocol)) {
      throw new Error('La API respondió, pero el enlace de descarga usa un protocolo no válido.')
    }

    const title = data?.result?.title
    await conn.sendMessage(m.chat, {
      text: `✅ Izuka API respondió correctamente y devolvió un enlace de descarga.${title ? `\nTítulo: ${title}` : ''}`
    }, { quoted: m })
    await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {})
  } catch (error) {
    console.error('[TEST IZUKA API]', error)
    const detail = error.response
      ? `HTTP ${error.response.status}`
      : error.code === 'ECONNABORTED'
        ? 'La solicitud excedió el límite de 60 segundos.'
        : error.message || 'Error desconocido.'
    await conn.sendMessage(m.chat, {
      text: `❌ Izuka API no pudo completar la prueba.\n${detail}`
    }, { quoted: m })
    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {})
  }
}

handler.help = ['testmusicapi <enlace de YouTube> - Comprueba Izuka API']
handler.command = ['testmusicapi']
handler.tags = ['descargas']

export default handler
