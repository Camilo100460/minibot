import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../plugins/rpg-adivinanza.js'
import futbol from '../plugins/rpg-futbol.js'
import matematicas from '../plugins/math-challenge.js'

function setup(t) {
  const previous = { db: global.db, moneda: global.moneda, rcanal: global.rcanal }
  global.db = { data: { users: {} }, write: async () => {} }
  global.moneda = 'USD'
  global.rcanal = { contextInfo: {} }
  t.after(() => Object.assign(global, previous))
  const sent = []
  const conn = { sendMessage: async (chat, content, options) => {
    sent.push({ chat, content, options })
    return { key: { id: 'pregunta-1' } }
  } }
  const start = { chat: 'grupo', sender: 'creador@s.whatsapp.net', key: { id: 'comando' } }
  const answer = (text, id = 'pregunta-1', chat = 'grupo') => ({
    chat, sender: 'jugador@s.whatsapp.net', text, quoted: { id }, key: { id: 'respuesta' }
  })
  return { sent, conn, start, answer }
}

test('registra la respuesta citada, reacciona al error y premia una sola vez', async t => {
  const env = setup(t)
  await handler(env.start, { conn: env.conn })
  const round = global.db.data.adivinanzasActivas.grupo
  assert.equal(round.expiresAt - round.timestamp, 60_000)
  assert.match(env.sent[0].content.text, /Responde citando/)
  assert.equal(global.db.data.users[env.start.sender].lastAdivinanza > 0, true)
  await handler.all(env.answer('incorrecto'), { conn: env.conn })
  assert.equal(env.sent.at(-1).content.react.text, '❌')
  assert.equal(round.activa, true)
  const message = env.answer(`  ${round.respuesta.toUpperCase()}! `)
  await Promise.all([handler.all(message, { conn: env.conn }), handler.all(message, { conn: env.conn })])
  const winner = global.db.data.users[message.sender]
  assert.ok(winner.coins >= 250 && winner.coins <= 500)
  assert.equal(winner.coins, round.premio)
  assert.equal(round.ganador, message.sender)
  assert.equal(round.activa, false)
  assert.equal(env.sent.filter(entry => entry.content.text?.includes('¡Correcto')).length, 1)
})

test('ignora mensajes sin cita, citas de otras preguntas y otros chats', async t => {
  const env = setup(t)
  await handler(env.start, { conn: env.conn })
  const round = global.db.data.adivinanzasActivas.grupo
  await handler.all({ ...env.answer(round.respuesta), quoted: undefined }, { conn: env.conn })
  await handler.all(env.answer(round.respuesta, 'otro'), { conn: env.conn })
  await handler.all(env.answer(round.respuesta, 'pregunta-1', 'otro-grupo'), { conn: env.conn })
  assert.equal(env.sent.length, 1)
  assert.equal(round.activa, true)
})

test('no reemplaza una ronda activa y conserva el tiempo de espera del creador', async t => {
  const env = setup(t)
  await handler(env.start, { conn: env.conn })
  const round = global.db.data.adivinanzasActivas.grupo
  await handler({ ...env.start, sender: 'otro@s.whatsapp.net' }, { conn: env.conn })
  assert.match(env.sent.at(-1).content.text, /Ya hay una adivinanza activa/)
  assert.equal(global.db.data.adivinanzasActivas.grupo, round)
  await handler(env.start, { conn: env.conn })
  assert.match(env.sent.at(-1).content.text, /Debes esperar/)
})

test('no premia respuestas posteriores al vencimiento', async t => {
  const env = setup(t)
  await handler(env.start, { conn: env.conn })
  const round = global.db.data.adivinanzasActivas.grupo
  round.expiresAt = Date.now() - 1
  await handler.all(env.answer(round.respuesta), { conn: env.conn })
  assert.match(env.sent.at(-1).content.text, /Se acabó el tiempo/)
  assert.equal(round.activa, false)
  assert.equal(global.db.data.users['jugador@s.whatsapp.net'], undefined)
})

test('un fallo al enviar la pregunta no deja ronda ni enfriamiento', async t => {
  const env = setup(t)
  const originalError = console.error
  console.error = () => {}
  t.after(() => { console.error = originalError })
  let calls = 0
  env.conn.sendMessage = async () => {
    calls++
    if (calls === 1) throw new Error('fallo de envío')
    return { key: { id: 'error' } }
  }
  await handler(env.start, { conn: env.conn })
  assert.equal(global.db.data.adivinanzasActivas.grupo, undefined)
  assert.equal(global.db.data.users[env.start.sender].lastAdivinanza, undefined)
  assert.equal(calls, 2)
})

test('fútbol y matemáticas conservan sus rondas de 30 segundos y respuestas citadas', async t => {
  const env = setup(t)
  for (const [game, activeKey] of [[futbol, 'adivinanzasFutbolActivas'], [matematicas, 'matematicasActivas']]) {
    await game(env.start, { conn: env.conn })
    const round = global.db.data[activeKey].grupo
    assert.equal(round.expiresAt - round.timestamp, 30_000)
    await game.all(env.answer(String(round.respuesta)), { conn: env.conn })
    assert.equal(round.activa, false)
    assert.ok(round.premio >= 250 && round.premio <= 500)
  }
})
