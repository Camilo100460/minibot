import axios from 'axios'
import crypto from 'node:crypto'
import { searchYouTubeFirst } from '../lib/youtube-search.js'
import { convertBufferToMp3 } from '../lib/audio-to-mp3.js'

const MAX_BYTES = 60 * 1024 * 1024
const MAX_DURATION = 15 * 60
const CACHE_TTL_MS = 15 * 60 * 1000
const CACHE_MAX_ITEMS = 5

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

const audioCache = new Map()

// ---------------------------------------------
// VALIDACIONES
// ---------------------------------------------

function getYouTubeUrl(value) {
  try {
    const url = new URL(value)

    const hosts = [
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
      'youtu.be'
    ]

    if (!['http:', 'https:'].includes(url.protocol)) return null
    if (!hosts.includes(url.hostname.toLowerCase())) return null

    return url.href
  } catch {
    return null
  }
}

function safeFileName(value) {
  return String(value || 'audio')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100) || 'audio'
}

function allowedDownloadUrl(value) {
  try {
    const url = new URL(value)

    if (!['http:', 'https:'].includes(url.protocol)) return false
    if (url.username || url.password) return false

    const host = url.hostname.toLowerCase()

    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host)
    ) {
      return false
    }

    return true
  } catch {
    return false
  }
}

function durationSeconds(video) {
  if (!video) return 0

  if (typeof video.duration === 'number') {
    return video.duration
  }

  if (typeof video.seconds === 'number') {
    return video.seconds
  }

  const duration = String(
    video.timestamp ||
    video.duration ||
    ''
  )

  if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(duration)) {
    const parts = duration.split(':').map(Number)

    if (parts.length === 2) {
      return parts[0] * 60 + parts[1]
    }

    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }

  return 0
}

// ---------------------------------------------
// PETICIONES HTTP
// ---------------------------------------------

async function requestJson(url, options = {}) {
  const response = await axios({
    url,
    method: options.method || 'GET',
    data: options.data,
    headers: {
      'User-Agent': UA,
      'Accept': 'application/json, text/plain, */*',
      ...options.headers
    },
    timeout: 60000,
    maxRedirects: 3,
    validateStatus: status => status >= 200 && status < 400
  })

  return response.data
}

async function getFile(url) {
  if (!allowedDownloadUrl(url)) {
    throw new Error('URL de descarga no permitida')
  }

  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 120000,
    maxRedirects: 3,
    maxContentLength: MAX_BYTES,
    maxBodyLength: MAX_BYTES,
    headers: {
      'User-Agent': UA,
      'Accept': '*/*'
    },
    beforeRedirect: (options) => {
      const nextUrl = `${options.protocol}//${options.hostname}${options.path}`

      if (!allowedDownloadUrl(nextUrl)) {
        throw new Error('Redirección bloqueada')
      }
    }
  })

  const buffer = Buffer.from(response.data)

  if (!buffer.length) {
    throw new Error('La descarga llegó vacía')
  }

  if (buffer.length > MAX_BYTES) {
    throw new Error('El archivo supera los 60 MB')
  }

  const contentType = String(
    response.headers['content-type'] || ''
  ).toLowerCase()

  if (
    contentType.includes('text/html') ||
    contentType.includes('application/json') ||
    contentType.includes('text/plain')
  ) {
    throw new Error('La API devolvió una respuesta que no es un video')
  }

  return buffer
}

// ---------------------------------------------
// EXTRAER URL DE IZUKA
// ---------------------------------------------

function extraerUrlVideoIzuka(data) {
  const candidates = []

  function add(value) {
    if (typeof value === 'string' && value.startsWith('http')) {
      candidates.push(value)
    }
  }

  function inspect(item) {
    if (!item || typeof item !== 'object') return

    add(item.download_url)
    add(item.downloadUrl)
    add(item.url)
    add(item.link)

    if (Array.isArray(item.medias)) {
      for (const media of item.medias) {
        if (!media) continue

        const type = String(
          media.type ||
          media.quality ||
          media.format ||
          ''
        ).toLowerCase()

        // Priorizar archivos de video con audio.
        if (
          type.includes('audio') &&
          !type.includes('video')
        ) continue

        add(media.url)
        add(media.download_url)
        add(media.downloadUrl)
      }
    }
  }

  inspect(data)
  inspect(data?.result)
  inspect(data?.data)
  inspect(data?.result?.data)

  for (const url of candidates) {
    if (allowedDownloadUrl(url)) return url
  }

  return null
}

// ---------------------------------------------
// API IZUKA
// ---------------------------------------------

async function downloadFromIzuka(videoUrl) {
  const endpoint =
    `https://my.izuka-api.xyz/api/downloader/ytmp4?url=${encodeURIComponent(videoUrl)}`

  const data = await requestJson(endpoint)

  const downloadUrl = extraerUrlVideoIzuka(data)

  if (!downloadUrl) {
    throw new Error('Izuka no proporcionó un enlace de descarga')
  }

  return await getFile(downloadUrl)
}

// ---------------------------------------------
// API NEXRAY
// ---------------------------------------------

async function downloadFromNexray(videoUrl) {
  const endpoint =
    `https://api.nexray.eu.cc/downloader/ytmp4?url=${encodeURIComponent(videoUrl)}`

  const data = await requestJson(endpoint)

  const downloadUrl =
    data?.result?.url ||
    data?.result?.download_url ||
    data?.data?.url ||
    data?.data?.download_url ||
    data?.url ||
    data?.download_url

  if (!downloadUrl || !allowedDownloadUrl(downloadUrl)) {
    throw new Error('Nexray no proporcionó un enlace válido')
  }

  return await getFile(downloadUrl)
}

// ---------------------------------------------
// API SAVETUBE
// ---------------------------------------------

function decryptSaveTube(encrypted) {
  const key = Buffer.from(
    'C5D58EF67A7584E4A29F6C35BBC4EB12',
    'hex'
  )

  const raw = Buffer.from(encrypted, 'base64')

  if (raw.length <= 16) {
    throw new Error('Respuesta cifrada inválida')
  }

  const iv = raw.subarray(0, 16)
  const ciphertext = raw.subarray(16)

  const decipher = crypto.createDecipheriv(
    'aes-128-cbc',
    key,
    iv
  )

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final()
  ])

  return JSON.parse(decrypted.toString('utf8'))
}

async function downloadFromSaveTube(videoUrl) {
  // Obtener CDN
  const cdnData = await requestJson(
    'https://media.savetube.vip/api/random-cdn'
  )

  const cdn =
    cdnData?.cdn ||
    cdnData?.data?.cdn ||
    cdnData?.url ||
    cdnData?.data?.url

  if (!cdn) {
    throw new Error('SaveTube no proporcionó un CDN')
  }

  let base

  try {
    const parsed = new URL(cdn)

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Protocolo inválido')
    }

    if (!allowedDownloadUrl(cdn)) {
      throw new Error('CDN no permitido')
    }

    base = parsed.origin
  } catch {
    throw new Error('CDN de SaveTube inválido')
  }

  // Obtener información del video
  const infoResponse = await requestJson(
    `${base}/v2/info`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      data: {
        url: videoUrl
      }
    }
  )

  const encrypted =
    infoResponse?.data ||
    infoResponse?.result?.data ||
    infoResponse?.encrypted

  if (!encrypted || typeof encrypted !== 'string') {
    throw new Error('SaveTube no devolvió información válida')
  }

  const info = decryptSaveTube(encrypted)

  if (!info?.key) {
    throw new Error('SaveTube no proporcionó la clave del video')
  }

  // Solicitar descarga
  const downloadResponse = await requestJson(
    `${base}/download`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      data: {
        downloadType: 'video',
        quality: '360',
        key: info.key
      }
    }
  )

  const downloadUrl =
    downloadResponse?.data?.downloadUrl ||
    downloadResponse?.downloadUrl ||
    downloadResponse?.result?.downloadUrl

  if (!downloadUrl || !allowedDownloadUrl(downloadUrl)) {
    throw new Error('SaveTube no proporcionó un enlace de descarga válido')
  }

  return await getFile(downloadUrl)
}

// ---------------------------------------------
// INTENTAR TODAS LAS APIS
// ---------------------------------------------

async function downloadVideoWithApis(videoUrl) {
  const sources = [
    ['Izuka', downloadFromIzuka],
    ['Nexray', downloadFromNexray],
    ['SaveTube', downloadFromSaveTube]
  ]

  const errors = []

  for (const [name, download] of sources) {
    try {
      console.log(`[PLAY] Intentando descargar con ${name}...`)

      const buffer = await download(videoUrl)

      if (!Buffer.isBuffer(buffer) || buffer.length < 20000) {
        throw new Error('El archivo descargado no es válido')
      }

      console.log(`[PLAY] Descarga exitosa con ${name}`)

      return buffer
    } catch (error) {
      console.error(`[PLAY] ${name}:`, error.message)
      errors.push(`${name}: ${error.message}`)
    }
  }

  throw new Error(
    `No fue posible descargar el video. ${errors.join(' | ')}`
  )
}

// ---------------------------------------------
// CACHÉ DE AUDIO
// ---------------------------------------------

function cachedAudio(key) {
  const item = audioCache.get(key)

  if (!item) return null

  if (Date.now() - item.createdAt > CACHE_TTL_MS) {
    audioCache.delete(key)
    return null
  }

  return item.buffer
}

function cacheAudio(key, buffer) {
  audioCache.set(key, {
    buffer,
    createdAt: Date.now()
  })

  while (audioCache.size > CACHE_MAX_ITEMS) {
    const oldest = audioCache.keys().next().value
    audioCache.delete(oldest)
  }
}

// ---------------------------------------------
// REACCIONES
// ---------------------------------------------

async function react(conn, m, emoji) {
  try {
    await conn.sendMessage(m.chat, {
      react: {
        text: emoji,
        key: m.key
      }
    })
  } catch {}
}

// ---------------------------------------------
// COMANDO PLAY
// ---------------------------------------------

let handler = async (m, { conn, text }) => {
  const query = String(text || '').trim()

  if (!query) {
    return m.reply(
      '🎵 Escribe el nombre de una canción o pega un enlace de YouTube.\n\nEjemplo: .play Feid Luna'
    )
  }

  await react(conn, m, '⏳')

  try {
    let video

    // Buscar video o utilizar enlace
    const youtubeUrl = getYouTubeUrl(query)

    if (youtubeUrl) {
      video = {
        url: youtubeUrl,
        title: query,
        duration: 0
      }
    } else {
      const result = await searchYouTubeFirst(query)

      if (!result) {
        throw new Error('No encontré resultados para tu búsqueda')
      }

      video = Array.isArray(result) ? result[0] : result

      if (!video) {
        throw new Error('No encontré resultados para tu búsqueda')
      }
    }

    const videoUrl =
      getYouTubeUrl(video.url) ||
      (video.videoId
        ? `https://www.youtube.com/watch?v=${video.videoId}`
        : null)

    if (!videoUrl) {
      throw new Error('No se pudo obtener un enlace válido de YouTube')
    }

    const title =
      video.title ||
      video.name ||
      query

    const duration = durationSeconds(video)

    if (duration > MAX_DURATION) {
      throw new Error('El video supera el límite de 15 minutos')
    }

    // Revisar caché
    let audioBuffer = cachedAudio(videoUrl)

    if (!audioBuffer) {
      // Descargar video con las APIs
      const videoBuffer = await downloadVideoWithApis(videoUrl)

      // Convertir video a MP3
      audioBuffer = await convertBufferToMp3(videoBuffer)

      if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length < 10000) {
        throw new Error('No se pudo convertir el video a MP3')
      }

      if (audioBuffer.length > MAX_BYTES) {
        throw new Error('El audio supera el límite permitido')
      }

      cacheAudio(videoUrl, audioBuffer)
    }

    // Enviar audio
    await conn.sendMessage(
      m.chat,
      {
        audio: audioBuffer,
        mimetype: 'audio/mpeg',
        fileName: `${safeFileName(title)}.mp3`,
        ptt: false
      },
      {
        quoted: m
      }
    )

    await react(conn, m, '✅')

  } catch (error) {
    console.error('[PLAY ERROR]', error)

    await react(conn, m, '❌')

    await m.reply(
      `❌ No se pudo obtener el audio.\n\n${error.message || 'Error desconocido'}`
    )
  }
}

handler.help = [
  'play <canción o enlace de YouTube> - Busca y envía audio'
]

handler.command = ['play', 'ytmp3', 'playaudio']
handler.tags = ['descargas']
handler.group = true

export default handler
