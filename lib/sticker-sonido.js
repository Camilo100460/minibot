import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { getMediaKeys, proto, prepareWAMessageMedia } from '@whiskeysockets/baileys'

const cache = new Map()
const pending = new Map()
const MAX_CACHE = 600
const RETRY_WINDOW_MS = 15 * 60_000
const CACHE_FILE = path.join(process.cwd(), 'storage', 'stickers-sonido-cache.json')
let saveTimer

function loadCache() {
  try {
    const saved = JSON.parse(readFileSync(CACHE_FILE, 'utf8'))
    for (const [key, value] of Object.entries(saved).slice(-MAX_CACHE)) {
      if (typeof value !== 'string') throw new Error('Entrada de caché inválida')
      cache.set(key, Buffer.from(value, 'base64'))
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[sticker-sonido] Error al cargar la caché:', error.message)
  }
}

function saveCache() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      mkdirSync(path.dirname(CACHE_FILE), { recursive: true })
      const temp = `${CACHE_FILE}.${process.pid}.tmp`
      const data = Object.fromEntries([...cache].map(([key, value]) => [key, value.toString('base64')]))
      writeFileSync(temp, JSON.stringify(data), { mode: 0o600 })
      renameSync(temp, CACHE_FILE)
    } catch (error) {
      console.error('[sticker-sonido] Error al guardar la caché:', error.message)
    }
  }, 3000)
}

const varint = value => {
  let n = BigInt(value)
  const bytes = []
  while (n > 127n) {
    bytes.push(Number((n & 127n) | 128n))
    n >>= 7n
  }
  bytes.push(Number(n))
  return Buffer.from(bytes)
}
const fieldBytes = (field, bytes) => Buffer.concat([varint((field << 3) | 2), varint(bytes.length), bytes])
const fieldNumber = (field, value) => Buffer.concat([varint(field << 3), varint(value)])
const mediaContext = (key, extra = Buffer.alloc(0)) => fieldBytes(17, Buffer.concat([
  extra, fieldBytes(74, Buffer.concat([fieldNumber(1, 1), fieldBytes(2, Buffer.from(key))]))
]))

function findField(bytes, target) {
  let pos = 0
  const readVarint = () => {
    let value = 0
    let shift = 0
    while (pos < bytes.length && shift < 56) {
      const byte = bytes[pos++]
      value += (byte & 127) * 2 ** shift
      if (!(byte & 128)) return value
      shift += 7
    }
    throw new Error('Protobuf incompleto')
  }
  while (pos < bytes.length) {
    const tag = readVarint()
    const wire = tag & 7
    if (wire === 0) readVarint()
    else if (wire === 1) pos += 8
    else if (wire === 5) pos += 4
    else if (wire === 2) {
      const length = readVarint()
      if (pos + length > bytes.length) throw new Error('Campo protobuf incompleto')
      if (Math.floor(tag / 8) === target) return bytes.subarray(pos, pos + length)
      pos += length
    } else throw new Error(`Tipo protobuf no compatible: ${wire}`)
    if (pos > bytes.length) throw new Error('Protobuf incompleto')
  }
  return null
}

function sourceBytes(reader, length) {
  if (reader instanceof Uint8Array && length === undefined) return reader
  if (reader?.buf && typeof length === 'number') return reader.buf.subarray(reader.pos, reader.pos + length)
  return null
}

function rememberAudio(sha, audio) {
  if (!sha?.length || !audio?.length) return
  const key = Buffer.from(sha).toString('base64')
  cache.delete(key)
  cache.set(key, Buffer.from(audio))
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value)
  saveCache()
}

export function audioDeSticker(sha) {
  const key = typeof sha === 'string' ? sha : sha?.length ? Buffer.from(sha).toString('base64') : null
  return key ? cache.get(key) || null : null
}

// Baileys todavía no conoce el contenedor experimental ni el audio del sticker.
export function instalarStickerSonido() {
  if (proto.Message.__painStickerSonido) return
  loadCache()
  const encode = proto.Message.encode
  const decode = proto.Message.decode
  const decodeSticker = proto.Message.StickerMessage.decode

  proto.Message.encode = function (message, writer) {
    const secret = message?.messageContextInfo?.messageSecret
    const raw = !message?.deviceSentMessage && secret && pending.get(Buffer.from(secret).toString('base64'))
    let content = message
    if (raw && message.stickerMessage) {
      content = { ...message }
      delete content.stickerMessage
    }
    const result = encode.call(this, content, writer)
    if (raw) result.uint32((134 << 3) | 2).bytes(raw)
    return result
  }
  proto.Message.decode = function (reader, length, ...rest) {
    const bytes = sourceBytes(reader, length)
    const message = decode.call(this, reader, length, ...rest)
    if (bytes && !Object.keys(message).some(key => !['messageContextInfo', 'senderKeyDistributionMessage'].includes(key))) {
      try {
        const container = findField(bytes, 134)
        const inner = container && findField(container, 1)
        if (inner) {
          const decoded = decode.call(proto.Message, inner)
          if (decoded.stickerMessage) message.stickerMessage = decoded.stickerMessage
        }
      } catch (error) {
        console.error('[sticker-sonido] Error al leer el contenedor:', error.message)
      }
    }
    return message
  }
  proto.Message.StickerMessage.decode = function (reader, length, ...rest) {
    const bytes = sourceBytes(reader, length)
    const sticker = decodeSticker.call(this, reader, length, ...rest)
    if (bytes) {
      try {
        const audio = findField(bytes, 26)
        if (audio) rememberAudio(sticker.fileSha256, audio)
      } catch (error) {
        console.error('[sticker-sonido] Error al leer el audio:', error.message)
      }
    }
    return sticker
  }
  Object.defineProperty(proto.Message, '__painStickerSonido', { value: true })
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    const timer = setTimeout(() => child.kill(), 60_000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    child.once('close', code => {
      clearTimeout(timer)
      if (code === 0) resolve(stdout)
      else reject(new Error(`${command}: ${stderr.trim().slice(-800) || `código ${code}`}`))
    })
  })
}

export async function extraerAudioOgg(buffer, seconds = 7) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pain-sticker-audio-'))
  const input = path.join(dir, 'video')
  const output = path.join(dir, 'audio.ogg')
  try {
    await fs.writeFile(input, buffer)
    const info = await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'json', input])
    if (!JSON.parse(info).streams?.length) return null
    await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', input, '-t', String(seconds), '-map', '0:a:0', '-vn', '-c:a', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000', '-avoid_negative_ts', 'make_zero', output])
    const duration = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', output])
    const actualSeconds = Number(duration.trim())
    if (!Number.isFinite(actualSeconds) || actualSeconds <= 0) throw new Error('No se pudo determinar la duración del audio')
    return { buffer: await fs.readFile(output), seconds: Math.min(seconds, actualSeconds) }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

async function audioStreamingSidecar(buffer, mediaKey) {
  const { cipherKey, iv, macKey } = await getMediaKeys(mediaKey, 'audio')
  const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv)
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()])
  const mac = crypto.createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10)
  const data = Buffer.concat([iv, encrypted, mac])
  const sidecar = []
  for (let offset = 0; offset < data.length; offset += 65536) {
    sidecar.push(crypto.createHmac('sha256', macKey)
      .update(data.subarray(offset, offset + 65552)).digest().subarray(0, 10))
  }
  return Buffer.concat(sidecar)
}

export async function enviarStickerConSonido(conn, jid, webp, audio, seconds = 7, { quoted } = {}) {
  instalarStickerSonido()
  const options = { upload: conn.waUploadToServer }
  const { stickerMessage: sticker } = await prepareWAMessageMedia({ sticker: webp }, options)
  let audioBytes = audio.raw
  if (!audioBytes) {
    const { audioMessage } = await prepareWAMessageMedia({
      audio: audio.buf, mimetype: 'audio/ogg; codecs=opus', seconds: Math.max(1, Math.round(seconds))
    }, options)
    delete audioMessage.contextInfo
    delete audioMessage.ptt
    audioMessage.streamingSidecar = await audioStreamingSidecar(audio.buf, audioMessage.mediaKey)
    audioBytes = Buffer.concat([Buffer.from(proto.Message.AudioMessage.encode(audioMessage).finish()), mediaContext(audioMessage.mediaKey)])
  }
  sticker.isAnimated = true
  sticker.height = sticker.height || 512
  sticker.width = sticker.width || 512
  sticker.stickerSentTs = Date.now()
  delete sticker.contextInfo
  const quote = quoted?.key?.id ? Buffer.from(proto.ContextInfo.encode({
    stanzaId: quoted.key.id,
    participant: quoted.key.participant || quoted.sender || quoted.key.remoteJid,
    quotedMessage: { conversation: String(quoted.text || '').slice(0, 1024) }
  }).finish()) : Buffer.alloc(0)
  const stickerBytes = Buffer.concat([
    Buffer.from(proto.Message.StickerMessage.encode(sticker).finish()),
    mediaContext(sticker.mediaKey, quote), fieldNumber(24, 0), fieldBytes(26, audioBytes)
  ])
  const raw = fieldBytes(1, fieldBytes(26, stickerBytes))
  const secret = crypto.randomBytes(32)
  const key = secret.toString('base64')
  pending.set(key, raw)
  const timer = setTimeout(() => pending.delete(key), RETRY_WINDOW_MS)
  timer.unref()
  rememberAudio(sticker.fileSha256, audioBytes)
  return conn.relayMessage(jid, { stickerMessage: {}, messageContextInfo: { messageSecret: secret } }, {})
}
