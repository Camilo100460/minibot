import axios from 'axios'
import yts from 'yt-search'

const API_URL = 'https://my.izuka-api.xyz/api/downloader/ytmp3'
const MAX_AUDIO_BYTES = 50 * 1024 * 1024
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

function safeFileName(value) {
  return String(value || 'audio')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100) || 'audio'
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const query = text?.trim()
  if (!query) {
    return conn.sendMessage(m.chat, {
      text: `Escribe el nombre de una canción o un enlace de YouTube.\nEjemplo: ${usedPrefix + command} besos usados`
    }, { quoted: m })
  }

  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } }).catch(() => {})
  try {
    let videoUrl = getYouTubeUrl(query)
    let title

    if (!videoUrl) {
      const search = await yts(query)
      const video = search?.videos?.[0]
      if (!video?.url) throw new Error('No encontré esa canción en YouTube.')
      videoUrl = video.url
      title = video.title
    }

    const { data } = await axios.get(API_URL, {
      params: { url: videoUrl },
      timeout: 60_000
    })
    const downloadUrl = data?.result?.download_url || data?.result?.download
    if (!data?.status || !downloadUrl) {
      throw new Error(data?.message || data?.result?.message || 'Izuka API no devolvió un enlace de audio.')
    }

    let parsedDownloadUrl
    try {
      parsedDownloadUrl = new URL(downloadUrl)
    } catch {
      throw new Error('Izuka API devolvió un enlace de descarga no válido.')
    }
    if (!['http:', 'https:'].includes(parsedDownloadUrl.protocol)) {
      throw new Error('Izuka API devolvió un protocolo de descarga no permitido.')
    }

    const response = await axios.get(parsedDownloadUrl.href, {
      responseType: 'arraybuffer',
      timeout: 120_000,
      maxContentLength: MAX_AUDIO_BYTES,
      maxBodyLength: MAX_AUDIO_BYTES
    })
    const contentType = String(response.headers['content-type'] || '').toLowerCase()
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      throw new Error('El enlace de Izuka API no devolvió un archivo de audio.')
    }

    const audio = Buffer.from(response.data)
    if (!audio.length) throw new Error('Izuka API devolvió un archivo vacío.')
    if (audio.length > MAX_AUDIO_BYTES) throw new Error('El audio supera el límite de 50 MB.')

    await conn.sendMessage(m.chat, {
      audio,
      mimetype: 'audio/mpeg',
      ptt: false,
      fileName: `${safeFileName(title || data?.result?.title || query)}.mp3`
    }, { quoted: m })
    await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {})
  } catch (error) {
    console.error('[IZUKA]', error)
    const detail = error.response
      ? `Izuka API respondió HTTP ${error.response.status}.`
      : error.code === 'ECONNABORTED'
        ? 'La solicitud excedió el tiempo límite.'
        : error.message || 'Error desconocido.'
    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {})
    await conn.sendMessage(m.chat, {
      text: `❌ No pude enviar la canción.\n${detail}`
    }, { quoted: m })
  }
}

handler.help = ['izuka <canción o enlace de YouTube> - Busca y envía audio usando Izuka API']
handler.command = ['izuka']
handler.tags = ['descargas']

export default handler
