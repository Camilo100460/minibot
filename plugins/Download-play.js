import axios from 'axios'
import { searchYouTubeFirst } from '../lib/youtube-search.js'
import { convertBufferToMp3 } from '../lib/audio-to-mp3.js'

const API_URL = 'https://api.naufrabot.com/ytmp4'
const MAX_BYTES = 60 * 1024 * 1024
const CACHE_TTL_MS = 15 * 60 * 1000
const CACHE_MAX_ITEMS = 5
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const YOUTUBE_HOSTS = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'
])
const audioCache = new Map()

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

function findLink(data) {
  const result = data?.result || data?.data || data || {}
  const candidates = [result.download_url, result.download?.url, result.download, result.url, result.link, data?.url, data?.download]
  return candidates.find(value => typeof value === 'string' && /^https?:\/\//i.test(value)) || null
}

function allowedDownloadUrl(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '')
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === 'metadata.google.internal' ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) ||
    hostname.includes(':')
  ) return null
  return url.href
}

function durationSeconds(video) {
  if (Number.isFinite(video.seconds)) return video.seconds
  const duration = video.duration
  if (typeof duration === 'number' && Number.isFinite(duration)) return duration
  if (typeof duration !== 'string' || !/^\d+(?::\d{1,2}){1,2}$/.test(duration.trim())) return null
  return duration.trim().split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0)
}

async function getFile(url, params) {
  const response = await axios.get(url, {
    params,
    headers: { 'User-Agent': UA, Accept: '*/*' },
    responseType: 'arraybuffer',
    timeout: 120_000,
    maxRedirects: 3,
    beforeRedirect: options => {
      if (!allowedDownloadUrl(options.href)) throw new Error('El enlace de descarga no permitido.')
    },
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES
  })
  return {
    buf: Buffer.from(response.data),
    type: String(response.headers['content-type'] || '').toLowerCase()
  }
}

function cachedAudio(videoUrl) {
  const entry = audioCache.get(videoUrl)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    audioCache.delete(videoUrl)
    return null
  }
  return entry.audio
}

function cacheAudio(videoUrl, audio) {
  if (audioCache.size >= CACHE_MAX_ITEMS) {
    const oldest = audioCache.keys().next().value
    if (oldest) audioCache.delete(oldest)
  }
  audioCache.set(videoUrl, { audio, expiresAt: Date.now() + CACHE_TTL_MS })
}

async function react(conn, m, text) {
  try {
    await conn.sendMessage(m.chat, { react: { text, key: m.key } })
  } catch (error) {
    console.warn('[NAUFRA-PLAY] No se pudo enviar la reacción:', error.message)
  }
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const query = text?.trim()
  if (!query) {
    return conn.sendMessage(m.chat, {
      text: `Escribe el nombre de una canción o un enlace de YouTube.\nEjemplo: ${usedPrefix + command} besos usados`
    }, { quoted: m })
  }

  await react(conn, m, '⏳')
  try {
    const apiKey = String(process.env.NAUFRA_API_KEY || '').trim()
    if (!apiKey) throw new Error('Configura la variable NAUFRA_API_KEY para usar este comando.')

    let videoUrl = getYouTubeUrl(query)
    let title

    if (!videoUrl) {
      const video = await searchYouTubeFirst(query)
      if (!video) throw new Error('No encontré esa canción en YouTube.')
      if (durationSeconds(video) > 15 * 60) throw new Error('La canción dura más de 15 minutos.')
      const candidate = video.url || (video.videoId && `https://youtu.be/${video.videoId}`)
      videoUrl = getYouTubeUrl(candidate)
      if (!videoUrl) throw new Error('La búsqueda devolvió un enlace de YouTube inválido.')
      title = video.title
    }

    let audio = cachedAudio(videoUrl)
    if (!audio) {
      let { buf, type } = await getFile(API_URL, { apikey: apiKey, url: videoUrl })
      if (buf.length > MAX_BYTES) throw new Error('El archivo supera el límite de 60 MB.')
      if (type.includes('json') || type.includes('text/plain') || buf[0] === 0x7b) {
        let data
        try {
          data = JSON.parse(buf.toString('utf8'))
        } catch {
          throw new Error('NaufraBot devolvió una respuesta inválida.')
        }
        const link = findLink(data)
        if (!link) throw new Error(data?.message || data?.error || 'NaufraBot no devolvió el archivo.')
        const safeLink = allowedDownloadUrl(link)
        if (!safeLink) throw new Error('La API devolvió un enlace de descarga no permitido.')
        title = title || data?.result?.title || data?.title
        ;({ buf, type } = await getFile(safeLink))
      }

      if (type.includes('text/html') || type.includes('json') || type.includes('text/plain')) {
        throw new Error('NaufraBot no devolvió un archivo de video.')
      }
      if (buf.length < 20 * 1024) throw new Error('NaufraBot devolvió un archivo vacío.')
      if (buf.length > MAX_BYTES) throw new Error('El archivo supera el límite de 60 MB.')
      audio = await convertBufferToMp3(buf)
      cacheAudio(videoUrl, audio)
    }

    await conn.sendMessage(m.chat, {
      audio,
      mimetype: 'audio/mpeg',
      ptt: false,
      fileName: `${safeFileName(title || query)}.mp3`
    }, { quoted: m })
    await react(conn, m, '✅')
  } catch (error) {
    console.error('[NAUFRA-PLAY]', error?.message || error)
    const detail = error.response
      ? `NaufraBot respondió HTTP ${error.response.status}.`
      : error.code === 'ECONNABORTED'
        ? 'La solicitud excedió el tiempo límite.'
        : error.message || 'Error desconocido.'
    await react(conn, m, '❌')
    await conn.sendMessage(m.chat, {
      text: `❌ No pude enviar la canción.\n${detail}`
    }, { quoted: m })
  }
}

handler.help = ['play <canción o enlace de YouTube> - Busca y envía audio usando NaufraBot']
handler.command = ['play', 'ytmp3', 'playaudio']
handler.tags = ['descargas']
handler.group = true

export default handler
