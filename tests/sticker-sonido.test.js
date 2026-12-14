import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getMediaKeys, normalizeMessageContent, proto } from '@whiskeysockets/baileys'
import protobuf from 'protobufjs/minimal.js'

const exec = promisify(execFile)
const originalCwd = process.cwd()
const testCwd = await mkdtemp(path.join(os.tmpdir(), 'pain-test-cache-'))
process.chdir(testCwd)
const { default: stickerHandler } = await import('../plugins/stickers.js')
const { default: metaHandler } = await import('../plugins/stickers-delmeta.js')
const { audioDeSticker, enviarStickerConSonido, extraerAudioOgg, instalarStickerSonido } = await import('../lib/sticker-sonido.js')
const { serialize } = await import('../lib/simple.js')
after(async () => {
  await new Promise(resolve => setTimeout(resolve, 3200))
  process.chdir(originalCwd)
  await rm(testCwd, { recursive: true, force: true })
})

function bytesField(data, field) {
  const reader = protobuf.Reader.create(data)
  while (reader.pos < reader.len) {
    const tag = reader.uint32()
    if (tag >>> 3 === field && (tag & 7) === 2) return reader.bytes()
    reader.skipType(tag & 7)
  }
  return null
}

async function makeVideo(withAudio) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pain-test-video-'))
  try {
    const output = path.join(dir, 'video.mp4')
    const args = ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x48:r=10:d=1']
    if (withAudio) args.push('-f', 'lavfi', '-i', 'sine=frequency=440:duration=1')
    args.push('-t', '1', '-c:v', 'mpeg4')
    if (withAudio) args.push('-c:a', 'aac', '-ac', '2')
    args.push(output)
    await exec('ffmpeg', args)
    return await readFile(output)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('extrae audio Opus y detecta videos sin audio', async () => {
  const audio = await extraerAudioOgg(await makeVideo(true))
  assert.equal(audio.buffer.subarray(0, 4).toString(), 'OggS')
  const header = audio.buffer.indexOf(Buffer.from('OpusHead'))
  assert.ok(header >= 0)
  assert.equal(audio.buffer[header + 9], 1)
  assert.ok(audio.seconds > 0 && audio.seconds < 2)
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pain-test-opus-'))
  try {
    const file = path.join(dir, 'audio.ogg')
    await writeFile(file, audio.buffer)
    const { stdout } = await exec('ffprobe', [
      '-v', 'error', '-select_streams', 'a:0', '-show_entries',
      'packet=pts_time', '-of', 'csv=p=0', file
    ])
    const timestamps = stdout.trim().split(/\r?\n/).map(line => Number(line.split(',')[0]))
    assert.ok(timestamps.length > 1)
    assert.ok(timestamps.every((time, index) => Number.isFinite(time) && time >= 0 && (index === 0 || time >= timestamps[index - 1])))
    await exec('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  assert.equal(await extraerAudioOgg(await makeVideo(false)), null)
})

test('genera sidecar de audio con las ventanas del archivo cifrado subido', async () => {
  const audio = crypto.randomBytes(150_000)
  let uploadedAudio
  let messageBytes
  const conn = {
    waUploadToServer: async (file, options) => {
      if (options.mediaType === 'audio') uploadedAudio = await readFile(file)
      return { mediaUrl: 'https://example.invalid/media', directPath: '/media' }
    },
    relayMessage: async (jid, message) => { messageBytes = Buffer.from(proto.Message.encode(message).finish()) }
  }
  await enviarStickerConSonido(conn, 'grupo@g.us', Buffer.from('fake sticker'), { buf: audio }, 7)
  const sticker = bytesField(bytesField(bytesField(messageBytes, 134), 1), 26)
  const audioMessage = proto.Message.AudioMessage.decode(bytesField(sticker, 26))
  const keys = await getMediaKeys(audioMessage.mediaKey, 'audio')
  const data = Buffer.concat([keys.iv, uploadedAudio])
  const expected = []
  for (let offset = 0; offset < data.length; offset += 65536) {
    expected.push(crypto.createHmac('sha256', keys.macKey)
      .update(data.subarray(offset, offset + 65552)).digest().subarray(0, 10))
  }
  assert.equal(expected.length, 3)
  assert.deepEqual(Buffer.from(audioMessage.streamingSidecar), Buffer.concat(expected))
})

test('envía el formato experimental, lo decodifica y conserva audio al renombrar', async () => {
  const regular = { conversation: 'hola' }
  const before = Buffer.from(proto.Message.encode(regular).finish())
  instalarStickerSonido()
  assert.deepEqual(Buffer.from(proto.Message.encode(regular).finish()), before)

  const video = await makeVideo(true)
  const sent = []
  const uploads = []
  const conn = {
    user: { id: 'bot@s.whatsapp.net' },
    waUploadToServer: async (file, options) => {
      uploads.push(options.mediaType)
      return { mediaUrl: 'https://example.invalid/media', directPath: '/media' }
    },
    relayMessage: async (jid, message) => {
      assert.ok(normalizeMessageContent(message).stickerMessage)
      sent.push({ jid, bytes: Buffer.from(proto.Message.encode(message).finish()) })
      const deviceBytes = Buffer.from(proto.Message.encode({
        deviceSentMessage: { destinationJid: jid, message },
        messageContextInfo: message.messageContextInfo
      }).finish())
      assert.equal(bytesField(deviceBytes, 134), null)
      const deviceMessage = proto.Message.decode(deviceBytes)
      assert.ok(deviceMessage.deviceSentMessage.message.stickerMessage)
      return 'id'
    },
    sendFile: async () => { throw new Error('No debe enviar un sticker sin audio') },
    reply: async (jid, text) => { throw new Error(text) }
  }
  const m = {
    sender: 'usuario@s.whatsapp.net', chat: 'grupo@g.us', pushName: 'Usuario',
    key: { id: 'command-id', remoteJid: 'grupo@g.us', participant: 'usuario@s.whatsapp.net' },
    text: '.s',
    quoted: { msg: { mimetype: 'video/mp4', seconds: 1 }, download: async () => video }
  }
  await stickerHandler(m, { conn, args: [], usedPrefix: '.', command: 's' })
  assert.deepEqual(uploads, ['sticker', 'audio'])
  assert.equal(sent.length, 1)
  const container = bytesField(sent[0].bytes, 134)
  const inner = bytesField(container, 1)
  const stickerBytes = bytesField(inner, 26)
  const audioBytes = bytesField(stickerBytes, 26)
  const stickerContext = bytesField(stickerBytes, 17)
  assert.ok(bytesField(stickerContext, 74))
  const audio = proto.Message.AudioMessage.decode(audioBytes)
  assert.equal(audio.mimetype, 'audio/ogg; codecs=opus')
  assert.ok(bytesField(bytesField(audioBytes, 17), 74))
  const decoded = proto.Message.decode(sent[0].bytes)
  assert.ok(decoded.stickerMessage?.isAnimated)
  assert.equal(bytesField(sent[0].bytes, 26), null)
  assert.equal(decoded.stickerMessage.contextInfo.stanzaId, 'command-id')
  assert.ok(audioDeSticker(decoded.stickerMessage.fileSha256)?.length)

  const webp = await (async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'pain-test-webp-'))
    try {
      const output = path.join(dir, 'sticker.webp')
      await exec('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=0.1', '-frames:v', '1', output])
      return await readFile(output)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })()
  serialize()
  conn.downloadM = async () => webp
  const command = proto.WebMessageInfo.fromObject({
    key: { id: 'command-id', remoteJid: 'grupo@g.us', participant: 'usuario@s.whatsapp.net' },
    pushName: 'Usuario',
    message: { extendedTextMessage: { text: '.wm', contextInfo: {
      stanzaId: 'sticker-id',
      participant: 'usuario@s.whatsapp.net',
      quotedMessage: { stickerMessage: decoded.stickerMessage }
    } } }
  })
  command.conn = conn
  assert.equal(typeof command.quoted.fileSha256, 'string')
  assert.deepEqual(audioDeSticker(command.quoted.fileSha256), audioDeSticker(decoded.stickerMessage.fileSha256))
  await metaHandler(command, { conn, text: 'Nuevo|Autor', usedPrefix: '.', command: 'wm' })
  assert.equal(sent.length, 2)
  assert.deepEqual(uploads, ['sticker', 'audio', 'sticker'])
  assert.ok(audioDeSticker(proto.Message.decode(sent[1].bytes).stickerMessage.fileSha256))

  await new Promise(resolve => setTimeout(resolve, 3200))
  const moduleUrl = pathToFileURL(path.join(originalCwd, 'lib', 'sticker-sonido.js')).href
  const sha = Buffer.from(decoded.stickerMessage.fileSha256).toString('base64')
  const script = `import { instalarStickerSonido, audioDeSticker } from ${JSON.stringify(moduleUrl)}; instalarStickerSonido(); if (!audioDeSticker(Buffer.from(${JSON.stringify(sha)}, 'base64'))) process.exit(1)`
  await exec(process.execPath, ['--input-type=module', '-e', script], { cwd: testCwd })
})

test('un video sin audio sigue enviándose como sticker normal', async () => {
  const video = await makeVideo(false)
  const sent = []
  const m = {
    sender: 'otra-persona@s.whatsapp.net', chat: 'grupo@g.us',
    quoted: { msg: { mimetype: 'video/mp4', seconds: 1 }, download: async () => video }
  }
  const conn = {
    sendFile: async (...args) => { sent.push(args) },
    reply: async (jid, text) => { throw new Error(text) }
  }
  await stickerHandler(m, { conn, args: [], usedPrefix: '.', command: 's' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0][2], 'sticker.webp')
  assert.ok(sent[0][1].length <= 900 * 1024)
})
