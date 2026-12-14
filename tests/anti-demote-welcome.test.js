import test from 'node:test'
import assert from 'node:assert/strict'

import { isAntiDemoteExempt, getAntiDemote } from '../lib/anti-demote.js'
import { handleWelcomeGoodbye, replacePlaceholders } from '../lib/welcome-goodbye.js'

const conn = { user: { jid: '999@s.whatsapp.net' }, decodeJid: j => j }

test('anti-degradar exime al activador, dueños y bot, pero no a otros admins', () => {
  global.owner = [['111']]
  global.ownerLid = []
  const config = { by: ['222@s.whatsapp.net'] }
  assert.equal(isAntiDemoteExempt(conn, config, ['222@s.whatsapp.net']), true)
  assert.equal(isAntiDemoteExempt(conn, config, ['111@s.whatsapp.net']), true)
  assert.equal(isAntiDemoteExempt(conn, config, ['999@s.whatsapp.net']), true)
  assert.equal(isAntiDemoteExempt(conn, config, ['333@s.whatsapp.net']), false)
})

test('getAntiDemote crea configuración desactivada por defecto', () => {
  global.db = { data: {} }
  assert.deepEqual(getAntiDemote('g@g.us'), { enabled: false, by: [] })
})

test('replacePlaceholders soporta @user, @group, @desc y variables antiguas', () => {
  const data = { participant: '123@s.whatsapp.net', user: 'Ana', group: 'Club', description: 'Reglas', memberCount: 5, date: '1 de ENERO', time: '10:00' }
  assert.equal(replacePlaceholders('Hola @user a @group: @desc', data), 'Hola @123 a Club: Reglas')
  assert.equal(replacePlaceholders('${user} en ${group}', data), 'Ana en Club')
})

test('bienvenida y despedida se envían una sola vez cuando dos conexiones reciben el mismo evento', async () => {
  const groupId = 'dedupe-test@g.us'
  const sent = []
  global.db = {
    data: {
      bienvenidas: {
        [groupId]: {
          formatVersion: 3,
          enabled: true,
          welcomeEnabled: true,
          goodbyeEnabled: true,
          welcomeImgUrl: 'https://example.com/welcome.jpg',
          goodbyeImgUrl: 'https://example.com/goodbye.jpg'
        }
      },
      modoSub: {}
    }
  }
  const createConn = () => ({
    decodeJid: jid => jid,
    getName: async jid => jid,
    groupMetadata: async () => ({ subject: 'Grupo', participants: [] }),
    sendMessage: async (id, message) => {
      await new Promise(resolve => setTimeout(resolve, 10))
      sent.push({ id, message })
    }
  })
  const mainConn = createConn()
  const subConn = createConn()
  global.conn = mainConn

  for (const action of ['add', 'remove']) {
    const update = { id: groupId, participants: ['dedupe-user@s.whatsapp.net'], action }
    await Promise.all([
      handleWelcomeGoodbye(mainConn, update),
      handleWelcomeGoodbye(subConn, update),
      handleWelcomeGoodbye(mainConn, update)
    ])
  }

  assert.equal(sent.length, 2)
})
