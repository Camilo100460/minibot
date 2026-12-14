import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import axios from 'axios'
import yts from 'yt-search'

test('descarga con Naufra, convierte a audio y valida límites y errores', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'painbot-naufra-test-'))
  const oldTemp = process.env.TEMP
  const oldTmpDir = process.env.TMPDIR
  const oldKey = process.env.NAUFRA_API_KEY
  const oldGet = axios.get
  const oldSearch = yts.search
  const oldError = console.error
  process.env.TEMP = dir
  process.env.TMPDIR = dir
  process.env.NAUFRA_API_KEY = 'test-key'
  t.after(() => {
    if (oldTemp === undefined) delete process.env.TEMP
    else process.env.TEMP = oldTemp
    if (oldTmpDir === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = oldTmpDir
    if (oldKey === undefined) delete process.env.NAUFRA_API_KEY
    else process.env.NAUFRA_API_KEY = oldKey
    axios.get = oldGet
    yts.search = oldSearch
    console.error = oldError
    fs.rmSync(dir, { recursive: true, force: true })
  })

  const generated = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
    '-t', '3', '-c:v', 'mpeg4', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1'
  ], { maxBuffer: 2 * 1024 * 1024 })
  assert.equal(generated.status, 0, String(generated.stderr))
  assert.ok(generated.stdout.length >= 20 * 1024)

  const { default: handler } = await import('../plugins/Download-play.js')
  assert.ok(handler.command.includes('play'))
  assert.ok(!handler.command.includes('nplay'))
  assert.ok(!handler.command.includes('naufraplay'))
  const sent = []
  const conn = { sendMessage: async (...args) => sent.push(args) }
  const m = { chat: 'grupo', key: { id: 'm1' } }
  let seconds = 900
  let id = 'abcdefghijk'
  let apiCalls = []
  let response = { status: 200, headers: { 'content-type': 'video/mp4' }, data: generated.stdout }
  yts.search = async options => {
    const video = { videoId: id, title: 'Canción', seconds }
    return options.videoId ? video : { videos: [video] }
  }
  axios.get = async (url, options) => { apiCalls.push({ url, options }); return response }
  console.error = () => {}
  const run = text => handler(m, { conn, text, usedPrefix: '.', command: 'play' })

  await run('canción de prueba')
  assert.equal(apiCalls[0].url, 'https://api.naufrabot.com/ytmp4')
  assert.equal(apiCalls[0].options.params.apikey, 'test-key')
  const audio = sent.find(([, content]) => content.audio)?.[1]
  assert.equal(audio?.mimetype, 'audio/mpeg')
  assert.match(audio.fileName, /\.mp3$/)
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', '-i', 'pipe:0'], { input: audio.audio })
  assert.equal(probe.status, 0, String(probe.stderr))
  assert.equal(probe.stdout.toString().trim(), 'audio')
  await run('canción de prueba')
  assert.equal(apiCalls.length, 1)

  seconds = 901
  await run('canción larga')
  assert.match(sent.at(-1)[1].text, /15 minutos/)
  assert.equal(apiCalls.length, 1)
  seconds = 900
  id = 'bcdefghijkl'
  response = { status: 200, headers: { 'content-type': 'application/json' }, data: Buffer.from('{"result":{"url":"https://127.0.0.1/secret"}}') }
  await run('otro tema')
  assert.match(sent.at(-1)[1].text, /enlace de descarga no permitido/)
  assert.equal(apiCalls.length, 2)

  id = 'defghijklmn'
  axios.get = async (url, options) => {
    apiCalls.push({ url, options })
    if (url === 'https://api.naufrabot.com/ytmp4') {
      return { status: 200, headers: { 'content-type': 'application/json' }, data: Buffer.from('{"result":{"download":{"url":"https://cdn.example.com/media"}}}') }
    }
    return { status: 200, headers: { 'content-type': 'video/mp4' }, data: generated.stdout }
  }
  await run('https://youtu.be/defghijklmn')
  assert.equal(apiCalls.at(-1).url, 'https://cdn.example.com/media')
  assert.equal(apiCalls.at(-1).options.params, undefined)
  assert.equal(sent.at(-2)[1].mimetype, 'audio/mpeg')

  id = 'cdefghijklm'
  response = { status: 200, headers: { 'content-type': 'video/mp4' }, data: Buffer.alloc(60 * 1024 * 1024 + 1) }
  axios.get = async (url, options) => { apiCalls.push({ url, options }); return response }
  await run('archivo grande')
  assert.match(sent.at(-1)[1].text, /60 MB/)
  delete process.env.NAUFRA_API_KEY
  await run('sin clave')
  assert.match(sent.at(-1)[1].text, /NAUFRA_API_KEY/)
  assert.equal(apiCalls.length, 5)
})
