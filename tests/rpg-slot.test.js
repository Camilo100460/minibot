import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../plugins/rpg-slot.js'

test('muestra cuatro estrellas cuando sale el jackpot', async t => {
  const randomOriginal = Math.random
  const dbOriginal = global.db
  const monedaOriginal = global.moneda
  const canalOriginal = global.rcanal
  t.after(() => {
    Math.random = randomOriginal
    global.db = dbOriginal
    global.moneda = monedaOriginal
    global.rcanal = canalOriginal
  })

  const numeros = [0.01, 0.4]
  Math.random = () => numeros.shift()
  global.db = { data: { users: { jugador: { coins: 100 } } } }
  global.moneda = 'USD'
  global.rcanal = { contextInfo: {} }
  const enviados = []
  const conn = { async sendMessage(chat, contenido) { enviados.push({ chat, contenido }) } }
  const m = { chat: 'grupo@g.us', sender: 'jugador', isGroup: true }
  await handler(m, { conn, args: ['50'], usedPrefix: '.', command: 'slot' })

  assert.match(enviados[0].contenido.text, /║ ⭐ │ ⭐ │ ⭐ │ ⭐ ║/)
  assert.match(enviados[0].contenido.text, /\*200\* USD/)
  assert.equal(enviados[0].contenido.text.split('\n').length, 6)
  assert.equal(global.db.data.users.jugador.coins, 250)
})

test('muestra cero al perder y descuenta la apuesta', async t => {
  const randomOriginal = Math.random
  const dbOriginal = global.db
  const monedaOriginal = global.moneda
  const canalOriginal = global.rcanal
  t.after(() => {
    Math.random = randomOriginal
    global.db = dbOriginal
    global.moneda = monedaOriginal
    global.rcanal = canalOriginal
  })

  const numeros = [0.9, 0, 0.2, 0.4, 0.6]
  Math.random = () => numeros.shift()
  global.db = { data: { users: { jugador: { coins: 100 } } } }
  global.moneda = 'USD'
  global.rcanal = { contextInfo: {} }
  const enviados = []
  const conn = { async sendMessage(chat, contenido) { enviados.push({ chat, contenido }) } }
  const m = { chat: 'grupo@g.us', sender: 'jugador', isGroup: true }
  await handler(m, { conn, args: ['50'], usedPrefix: '.', command: 'slot' })

  assert.match(enviados[0].contenido.text, /║ 🍎 │ 🍊 │ 🍇 │ 💎 ║/)
  assert.match(enviados[0].contenido.text, /\*0\* USD/)
  assert.equal(enviados[0].contenido.text.split('\n').length, 6)
  assert.equal(global.db.data.users.jugador.coins, 50)
})

test('tres emojis iguales dan premio menor', async t => {
  const randomOriginal = Math.random
  const dbOriginal = global.db
  const monedaOriginal = global.moneda
  const canalOriginal = global.rcanal
  t.after(() => {
    Math.random = randomOriginal
    global.db = dbOriginal
    global.moneda = monedaOriginal
    global.rcanal = canalOriginal
  })

  const numeros = [0.3, 0.4, 0, 0.5]
  Math.random = () => numeros.shift()
  global.db = { data: { users: { jugador: { coins: 100 } } } }
  global.moneda = 'USD'
  global.rcanal = { contextInfo: {} }
  const enviados = []
  const conn = { async sendMessage(chat, contenido) { enviados.push({ chat, contenido }) } }
  const m = { chat: 'grupo@g.us', sender: 'jugador', isGroup: true }
  await handler(m, { conn, args: ['50'], usedPrefix: '.', command: 'slot' })

  assert.match(enviados[0].contenido.text, /║ 🍇 │ 🍇 │ 🍎 │ 🍇 ║/)
  assert.match(enviados[0].contenido.text, /\*50\* USD/)
  assert.equal(global.db.data.users.jugador.coins, 100)
})
