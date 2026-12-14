import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../plugins/ia-chatgpt.js'
import { askObscurify } from '../lib/obscurify.js'

test('mantiene los comandos, aísla la memoria y respeta los límites', async t => {
  const originalFetch = globalThis.fetch
  const originalError = console.error
  t.after(() => { globalThis.fetch = originalFetch; console.error = originalError })
  const requests = []
  let releaseFirst
  const firstWait = new Promise(resolve => { releaseFirst = resolve })
  let firstStarted
  const firstReady = new Promise(resolve => { firstStarted = resolve })
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body)
    requests.push({ url, body })
    const prompt = body.messages[0].content
    if (prompt.endsWith('Usuario: primer mensaje')) {
      firstStarted()
      await firstWait
    }
    if (prompt.endsWith('Usuario: mensaje limitado')) return { ok: false, status: 429 }
    if (prompt.endsWith('Usuario: mensaje vacío')) {
      return { ok: true, json: async () => ({ choices: [{ message: { content: '' } }] }) }
    }
    return { ok: true, json: async () => ({ choices: [{ message: { content: [{ text: 'Hola' }, { text: ' parce' }] } }] }) }
  }
  console.error = () => {}

  const sent = []
  const conn = { user: { id: 'bot-1' }, prefix: '.', sendMessage: async (...args) => sent.push(args) }
  const message = (chat, text) => ({ chat, text, key: { id: text } })
  const first = handler.all(message('grupo-a', 'Mini, primer mensaje'), { conn })
  await firstReady
  const second = handler(message('grupo-a', '.ia segundo mensaje'), {
    conn, text: 'segundo mensaje', usedPrefix: '.', command: 'ia'
  })
  await handler(message('grupo-b', '.ia otro grupo'), {
    conn, text: 'otro grupo', usedPrefix: '.', command: 'ia'
  })
  assert.equal(requests.length, 2)
  assert.equal(requests[0].url, 'https://obscurify.ai/anon/chat/completions')
  assert.match(requests[0].body.messages[0].content, /Usuario: primer mensaje$/)
  assert.doesNotMatch(requests[1].body.messages[0].content, /primer mensaje/)
  releaseFirst()
  await Promise.all([first, second])
  assert.match(requests[2].body.messages[0].content, /Usuario: primer mensaje\nAsistente: Hola parce/)
  assert.match(requests[2].body.messages[0].content, /Usuario: segundo mensaje$/)
  assert.ok(sent.every(([, content]) => content.text === 'Hola parce'))

  await handler(message('grupo-a', '.ia mensaje limitado'), {
    conn, text: 'mensaje limitado', usedPrefix: '.', command: 'ia'
  })
  assert.match(sent.at(-1)[1].text, /límite de uso/)
  await handler(message('grupo-a', '.ia mensaje vacío'), {
    conn, text: 'mensaje vacío', usedPrefix: '.', command: 'ia'
  })
  assert.match(sent.at(-1)[1].text, /No pude obtener una respuesta de Obscurify/)
  await handler(message('grupo-a', '.ia siguiente'), {
    conn, text: 'siguiente', usedPrefix: '.', command: 'ia'
  })
  assert.doesNotMatch(requests.at(-1).body.messages[0].content, /mensaje limitado|mensaje vacío/)
})

test('conserva como máximo diez mensajes de historial', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  let latestPrompt
  globalThis.fetch = async (_url, options) => {
    latestPrompt = JSON.parse(options.body).messages[0].content
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'respuesta' } }] }) }
  }
  for (let i = 1; i <= 7; i++) await askObscurify('chat-historial', 'Instrucciones', `pregunta ${i}`)
  assert.doesNotMatch(latestPrompt, /pregunta 1\b/)
  assert.match(latestPrompt, /pregunta 2\b/)
  assert.match(latestPrompt, /pregunta 7$/)
  assert.equal((latestPrompt.match(/Asistente: respuesta/g) || []).length, 5)
})
