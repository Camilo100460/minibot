import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

test('retira la web y conserva el registro de resultados por WhatsApp', async t => {
  const anterior = process.cwd()
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'pain-scrim2-test-'))
  process.chdir(carpeta)
  let cerrado = false
  global.__scrim2WebServer = {
    closeAllConnections() {},
    close(callback) { cerrado = true; callback() }
  }
  t.after(() => {
    delete global.__scrim2WebServer
    process.chdir(anterior)
    fs.rmSync(carpeta, { recursive: true, force: true })
  })

  const { default: handler } = await import('../plugins/corpscrim2.js')
  assert.equal(cerrado, true)
  assert.equal(handler.command.includes('web2'), false)

  const group = 'logos@g.us'
  const key = '1234'
  fs.writeFileSync(path.join('scrim-data-team2', 'claves.json'), JSON.stringify({ [key]: group }))
  const statePath = path.join('scrim-data-team2', 'logos_g_us.json')
  fs.writeFileSync(statePath, JSON.stringify({
    activo: true, salaActual: 1, totalSalas: 2, clave: key,
    equipos: { equipo: { nombre: 'Equipo', owner: 'admin' } }, resultados: {}
  }))
  const replies = []
  const m = {
    chat: 'resultados@g.us', sender: 'admin', key: {},
    text: '.puntos2 1234\n1 1 3',
    reply: async text => replies.push(text)
  }
  const sent = []
  const conn = { decodeJid: jid => jid, sendMessage: async (...args) => sent.push(args) }
  await handler(m, { conn, command: 'puntos2', args: [key], isOwner: true })

  const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'))
  assert.equal(saved.salaActual, 2)
  assert.deepEqual(saved.resultados['1'].equipo, { puesto: 1, kills: 3, puntos: 15 })
  assert.ok(sent.some(([, content]) => content.react?.text === '👍'))
  assert.ok(replies.some(text => text.includes('Equipo')))
})
