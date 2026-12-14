import { lookup } from 'node:dns'
import { Agent } from 'node:https'
import { BlockList, isIP } from 'node:net'
import axios from 'axios'
import yts from 'yt-search'
import { convertBufferToMp3 } from '../lib/audio-to-mp3.js'

const API_URL = 'https://api.naufrabot.com/ytmp4'
const MAX_DURATION_SECONDS = 15 * 60
const MAX_BYTES = 60 * 1024 * 1024
const MAX_CACHE_BYTES = 64 * 1024 * 1024
const MAX_CACHE_FILES = 4
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'])
const blocked = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]
]) blocked.addSubnet(address, prefix, 'ipv4')
for (const [address, prefix] of [
  ['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]
]) blocked.addSubnet(address, prefix, 'ipv6')

const agent = new Agent({
  lookup(hostname, options, callback) {
    lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) return callback(error)
      if (!addresses.length || addresses.some(({ address, family }) => blocked.check(address, `ipv${family}`))) {
        return callback(new Error('El proveedor devolvió una dirección de descarga no permitida.'))
      }
      if (options.all) return callback(null, addresses)
      callback(null, addresses[0].address, addresses[0].family)
    })
  }
})

const inFlight = new Map()
const cache = new Map()
let cacheBytes = 0
const waiting = []
let active = 0

function safeTitle(value) {
  return String(value || 'audio').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ').trim().slice(0, 100) || 'audio'
}

function youtubeVideoId(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || !YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null
    const videoId = url.hostname.toLowerCase() === 'youtu.be'
      ? url.pathname.slice(1).split('/')[0]
      : url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1]
    return /^[\w-]{11}$/.test(videoId || '') ? videoId : null
  } catch {
    return null
  }
}

function externalUrl(value) {
  let url
  try { url = new URL(value) } catch { throw new Error('Naufra devolvió un enlace inválido.') }
  if (url.protocol !== 'https:' || url.username || url.password || isIP(url.hostname.replace(/^\[|\]$/g, '')) ||
      url.hostname.toLowerCase() === 'localhost' || url.hostname.toLowerCase().endsWith('.localhost')) {
    throw new Error('Naufra devolvió un enlace de descarga no permitido.')
  }
  return url.href
}

async function fetchFile(url, params) {
  const apiKey = params?.apikey
  for (let redirects = 0; redirects <= 3; redirects++) {
    const current = externalUrl(url)
    if (apiKey && new URL(current).origin !== new URL(API_URL).origin &&
        (current.includes(encodeURIComponent(apiKey)) || current.includes(apiKey))) {
      throw new Error('Naufra devolvió una redirección no segura.')
    }
    const response = await axios.get(current, {
      params, httpsAgent: agent, proxy: false, maxRedirects: 0,
      validateStatus: status => (status >= 200 && status < 300) || [301, 302, 303, 307, 308].includes(status),
      headers: { Accept: '*/*' }, responseType: 'arraybuffer', timeout: 120_000,
      maxContentLength: MAX_BYTES, maxBodyLength: MAX_BYTES
    })
    if (response.status < 300) {
      return { buffer: Buffer.from(response.data), type: String(response.headers['content-type'] || '').toLowerCase() }
    }
    if (!response.headers.location || redirects === 3) throw new Error('Naufra devolvió demasiadas redirecciones.')
    const next = new URL(response.headers.location, current)
    url = next.href
    params = undefined
  }
}

async function fetchNaufraVideo(videoUrl) {
  const key = process.env.NAUFRA_API_KEY?.trim()
  if (!key) throw new Error('Falta configurar NAUFRA_API_KEY en el servidor.')
  let file = await fetchFile(API_URL, { apikey: key, url: videoUrl })
  if (file.type.includes('json') || file.type.includes('text/plain') || file.buffer[0] === 0x7b) {
    let data
    try { data = JSON.parse(file.buffer.toString('utf8')) } catch { throw new Error('Naufra devolvió una respuesta inválida.') }
    const result = data?.result || data?.data || data || {}
    const link = [result.download_url, result.download?.url, result.download, result.url, result.link, data?.url, data?.download]
      .find(value => typeof value === 'string' && /^https:\/\//i.test(value))
    if (!link) throw new Error('Naufra no devolvió un enlace de descarga.')
    file = await fetchFile(link)
  }
  if (/text\/|json/i.test(file.type)) throw new Error('Naufra no devolvió un archivo multimedia.')
  if (file.buffer.length < 20 * 1024) throw new Error('Naufra devolvió un archivo vacío o incompleto.')
  if (file.buffer.length > MAX_BYTES) throw new Error('El archivo supera el límite de 60 MB.')
  return file.buffer
}

async function downloadAudio(videoId) {
  const cached = cache.get(videoId)
  if (cached) {
    cache.delete(videoId)
    cache.set(videoId, cached)
    return cached
  }
  if (inFlight.has(videoId)) return inFlight.get(videoId)
  const task = (async () => {
    if (active >= 2) await new Promise(resolve => waiting.push(resolve))
    else active++
    try {
      const video = await fetchNaufraVideo(`https://www.youtube.com/watch?v=${videoId}`)
      const audio = await convertBufferToMp3(video)
      cache.set(videoId, audio)
      cacheBytes += audio.length
      while (cache.size > MAX_CACHE_FILES || cacheBytes > MAX_CACHE_BYTES) {
        const oldest = cache.keys().next().value
        cacheBytes -= cache.get(oldest).length
        cache.delete(oldest)
      }
      return audio
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  })().finally(() => inFlight.delete(videoId))
  inFlight.set(videoId, task)
  return task
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  const query = text?.trim()
  if (!query) {
    return conn.sendMessage(m.chat, {
      text: `Escribe el nombre de una canción o un enlace de YouTube.\nEjemplo: ${usedPrefix + command} luna`
    }, { quoted: m })
  }
  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } }).catch(error => console.warn('[play] Reacción:', error.message))
  try {
    if (!process.env.NAUFRA_API_KEY?.trim()) throw new Error('Falta configurar NAUFRA_API_KEY en el servidor.')
    const videoId = youtubeVideoId(query)
    if (!videoId && /^https?:\/\//i.test(query)) throw new Error('El enlace debe ser un video válido de YouTube.')
    const result = videoId ? await yts.search({ videoId }) : (await yts.search({ query, hl: 'es', gl: 'ES' }))?.videos?.[0]
    const resolvedId = result?.videoId || (result?.url && youtubeVideoId(result.url))
    if (!resolvedId || !/^[\w-]{11}$/.test(resolvedId)) throw new Error('No encontré esa canción en YouTube.')
    if (videoId && resolvedId !== videoId) throw new Error('No pude verificar el video solicitado.')
    if (!Number.isFinite(result.seconds) || result.seconds <= 0) throw new Error('No pude verificar la duración de la canción.')
    if (result.seconds > MAX_DURATION_SECONDS) throw new Error('La canción dura más de 15 minutos.')
    const audio = await downloadAudio(resolvedId)
    await conn.sendMessage(m.chat, {
      audio, mimetype: 'audio/mpeg', ptt: false, fileName: `${safeTitle(result.title)}.mp3`
    }, { quoted: m })
    await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(error => console.warn('[play] Reacción:', error.message))
  } catch (error) {
    const detail = axios.isAxiosError(error)
      ? error.response?.status ? `Naufra respondió HTTP ${error.response.status}.` : 'No se pudo conectar con Naufra.'
      : error.message || 'Error desconocido.'
    console.error('[play] No se pudo enviar la canción:', detail)
    await conn.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(reactionError => console.warn('[play] Reacción:', reactionError.message))
    await conn.sendMessage(m.chat, { text: `❌ No pude enviar la canción.\n${detail}` }, { quoted: m })
  }
}

handler.help = ['play <canción o enlace de YouTube> - Envía audio usando Naufra y FFmpeg']
handler.command = ['play', 'spotify', 'music', 'ytmp3', 'playaudio']
handler.tags = ['descargas']
handler.group = true

export default handler
