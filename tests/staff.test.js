import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../plugins/grupo-staff.js'

test('menciona solo a administradores y superadministradores, con mensaje opcional', async () => {
  const sent = []
  const m = { isGroup: true, chat: 'grupo@g.us', reply: async text => { throw new Error(text) } }
  const conn = {
    groupMetadata: async () => ({ participants: [
      { id: '111@s.whatsapp.net', admin: 'admin' },
      { id: '222@lid', admin: 'superadmin' },
      { id: '333@s.whatsapp.net', admin: null },
      { id: '111@s.whatsapp.net', admin: 'admin' }
    ] }),
    sendMessage: async (...args) => { sent.push(args) }
  }
  await handler(m, { conn, text: 'Necesito ayuda' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0][0], m.chat)
  assert.deepEqual(sent[0][1].mentions, ['111@s.whatsapp.net', '222@lid'])
  assert.match(sent[0][1].text, /Necesito ayuda/)
  assert.match(sent[0][1].text, /@111/)
  assert.match(sent[0][1].text, /@222/)
  assert.doesNotMatch(sent[0][1].text, /@333/)
  assert.equal(sent[0][2].quoted, m)
})

test('avisa fuera de grupos y si no hay administradores', async () => {
  const replies = []
  const m = { isGroup: false, chat: 'chat', reply: async text => replies.push(text) }
  await handler(m, { conn: {}, text: '' })
  assert.match(replies.pop(), /solo funciona en grupos/i)
  m.isGroup = true
  await handler(m, { conn: { groupMetadata: async () => ({ participants: [{ id: '1@lid', admin: null }] }) }, text: '' })
  assert.match(replies.pop(), /No encontré administradores/)
})

test('informa errores al consultar o enviar sin mencionar usuarios', async () => {
  const replies = []
  const m = { isGroup: true, chat: 'grupo@g.us', reply: async text => replies.push(text) }
  const oldLog = console.error
  console.error = () => {}
  try {
    await handler(m, { conn: { groupMetadata: async () => { throw new Error('falló') } }, text: '' })
    await handler(m, { conn: { groupMetadata: async () => ({ participants: [{ admin: 'admin' }] }) }, text: '' })
    assert.equal(replies.length, 2)
    assert.ok(replies.every(text => /No pude mencionar/.test(text)))
  } finally {
    console.error = oldLog
  }
})
