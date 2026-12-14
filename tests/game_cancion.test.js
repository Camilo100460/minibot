import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import handler from '../plugins/game_cancion.js'

const cancion = { jawaban: 'Canción de Prueba', artist: 'Artista', link_song: 'https://p.scdn.co/mp3-preview/test' }

function crearEntorno() {
  const enviados = []
  let contador = 0
  const conn = {
    async sendMessage(chat, contenido, opciones) {
      enviados.push({ chat, contenido, opciones })
      return { key: { id: `mensaje-${++contador}` } }
    }
  }
  const mensaje = (chat = 'chat', sender = 'jugador@s.whatsapp.net') => ({
    chat,
    sender,
    replies: [],
    async reply(text) { this.replies.push(text) }
  })
  return { conn, enviados, mensaje }
}

test('juego de canción: partida, pista, respuestas y recompensa', async t => {
  const originalGet = axios.get
  axios.get = async url => url === cancion.link_song
    ? { data: Buffer.from('audio') }
    : { data: [cancion] }
  t.after(() => { axios.get = originalGet })
  global.db = { data: { users: { 'jugador@s.whatsapp.net': { exp: 100 } } } }

  const { conn, enviados, mensaje } = crearEntorno()
  const inicio = mensaje()
  await handler(inicio, { conn, usedPrefix: '#', command: 'cancion' })
  assert.equal(enviados.length, 2)
  assert.match(enviados[0].contenido.text, /#pista/)
  const premio = Number(enviados[0].contenido.text.match(/Recompensa: (\d+) XP/)[1])
  assert.ok(premio >= 500 && premio <= 2000)
  assert.equal(enviados[1].contenido.audio.toString(), 'audio')

  const duplicado = mensaje()
  await handler(duplicado, { conn, usedPrefix: '#', command: 'canción' })
  assert.match(duplicado.replies[0], /Ya hay una partida/)
  const pista = mensaje()
  await handler(pista, { conn, usedPrefix: '#', command: 'pista' })
  assert.match(pista.replies[0], /C______ d_ P_____/)
  assert.match(pista.replies[0], /Artista/)

  const sinCita = mensaje()
  sinCita.text = 'cancion de prueba'
  await handler.all(sinCita, { conn })
  assert.equal(global.db.data.users[sinCita.sender].exp, 100)
  const incorrecta = mensaje()
  incorrecta.text = 'otra canción'
  incorrecta.quoted = { id: 'mensaje-1' }
  await handler.all(incorrecta, { conn })
  assert.equal(global.db.data.users[incorrecta.sender].exp, 100)
  const correcta = mensaje()
  correcta.text = '  CANCION   DE prueba '
  correcta.quoted = { id: 'mensaje-2' }
  await handler.all(correcta, { conn })
  assert.equal(global.db.data.users[correcta.sender].exp, 100 + premio)
  assert.match(enviados[2].contenido.text, /¡Correcto!/)
  await handler.all(correcta, { conn })
  assert.equal(global.db.data.users[correcta.sender].exp, 100 + premio)
})

test('reintenta audios fallidos y libera la partida si el catálogo falla', async t => {
  const originalGet = axios.get
  const originalRandom = Math.random
  const originalError = console.error
  t.after(() => { axios.get = originalGet; Math.random = originalRandom; console.error = originalError })
  console.error = () => {}
  Math.random = () => 0
  const rota = { ...cancion, link_song: 'https://p.scdn.co/mp3-preview/rota' }
  let fallaCatalogo = false
  axios.get = async url => {
    if (url === rota.link_song) throw new Error('403')
    if (url === cancion.link_song) return { data: Buffer.from('audio') }
    if (fallaCatalogo) throw new Error('catálogo no disponible')
    return { data: [rota, cancion] }
  }
  const { conn, enviados, mensaje } = crearEntorno()
  await handler(mensaje(), { conn, usedPrefix: '#', command: 'cancion' })
  assert.equal(enviados.length, 2)
  fallaCatalogo = true
  const inicioFallido = mensaje('otro-chat')
  await handler(inicioFallido, { conn, usedPrefix: '#', command: 'cancion' })
  assert.match(inicioFallido.replies[0], /No se pudo iniciar/)
  fallaCatalogo = false
  await handler(mensaje('otro-chat'), { conn, usedPrefix: '#', command: 'cancion' })
  assert.equal(enviados.length, 4)
})

test('vence sin otorgar XP y permite iniciar otra partida', async t => {
  const originalGet = axios.get
  const originalNow = Date.now
  t.after(() => { axios.get = originalGet; Date.now = originalNow })
  axios.get = async url => url === cancion.link_song ? { data: Buffer.from('audio') } : { data: [cancion] }
  let ahora = 1_000_000
  Date.now = () => ahora
  global.db = { data: { users: { 'jugador@s.whatsapp.net': { exp: 100 } } } }
  const { conn, enviados, mensaje } = crearEntorno()
  await handler(mensaje(), { conn, usedPrefix: '#', command: 'cancion' })
  ahora += 60_000
  const respuesta = mensaje()
  respuesta.text = 'Canción de Prueba'
  respuesta.quoted = { id: 'mensaje-1' }
  await handler.all(respuesta, { conn })
  assert.match(enviados[2].contenido.text, /Se acabó el tiempo/)
  assert.equal(global.db.data.users[respuesta.sender].exp, 100)
  await handler(mensaje(), { conn, usedPrefix: '#', command: 'cancion' })
  assert.equal(enviados.length, 5)
})

test('impide partidas simultáneas durante la descarga y anuncia el vencimiento', async t => {
  const originalGet = axios.get
  const originalSetTimeout = global.setTimeout
  const originalClearTimeout = global.clearTimeout
  t.after(() => {
    axios.get = originalGet
    global.setTimeout = originalSetTimeout
    global.clearTimeout = originalClearTimeout
  })
  let terminarDescarga
  let vencer
  let limpiar = 0
  global.setTimeout = callback => { vencer = callback; return { unref() {} } }
  global.clearTimeout = () => { limpiar++ }
  axios.get = async url => url === cancion.link_song
    ? new Promise(resolve => { terminarDescarga = resolve })
    : { data: [cancion] }
  const { conn, enviados, mensaje } = crearEntorno()
  const inicio = handler(mensaje(), { conn, usedPrefix: '#', command: 'cancion' })
  await new Promise(resolve => setImmediate(resolve))
  const duplicado = mensaje()
  await handler(duplicado, { conn, usedPrefix: '#', command: 'cancion' })
  assert.match(duplicado.replies[0], /Ya hay una partida/)
  const pista = mensaje()
  await handler(pista, { conn, usedPrefix: '#', command: 'pista' })
  assert.match(pista.replies[0], /preparando/)
  terminarDescarga({ data: Buffer.from('audio') })
  await inicio
  await vencer()
  assert.equal(limpiar, 1)
  assert.match(enviados[2].contenido.text, /Canción de Prueba/)
  const sinPartida = mensaje()
  await handler(sinPartida, { conn, usedPrefix: '#', command: 'pista' })
  assert.match(sinPartida.replies[0], /No hay una partida/)
})
