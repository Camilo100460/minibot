import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { blockSubbotCommand } from '../lib/subbot-command-access.js'

test('todos los alias declarados por los plugins de subbot son exclusivos de los dueños', async () => {
  const files = [
    'serbot-serbot', 'sub-bots', 'subbots-botinfo', 'set-botname',
    'set-botimg', 'set-autoread', 'modo-sub', 'reconnect-bots',
    'owner-reconnect-bots', 'subbots-maxsubs', 'owner-subme'
  ]
  const replies = []
  const m = { reply: async text => replies.push(text) }
  let count = 0

  for (const file of files) {
    const source = await readFile(new URL(`../plugins/${file}.js`, import.meta.url), 'utf8')
    const declaration = source.match(/handler\.command\s*=\s*\[([^\]]+)\]/)
    assert.ok(declaration, file)
    const commands = [...declaration[1].matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1])
    assert.ok(commands.length, file)
    for (const command of commands) {
      assert.equal(await blockSubbotCommand(command, [], false, m), true, command)
      assert.equal(await blockSubbotCommand(command, [], true, m), false, command)
      count++
    }
  }
  assert.equal(replies.length, count)
  assert.ok(replies.every(text => /solo.*dueños/i.test(text)))
})

test('también protege nuevos comandos etiquetados como subbot', async () => {
  const replies = []
  const m = { reply: async text => replies.push(text) }
  for (const tag of ['subbots', 'serbot']) {
    assert.equal(await blockSubbotCommand('nuevo', [tag], false, m), true)
    assert.equal(await blockSubbotCommand('nuevo', [tag], true, m), false)
  }
  assert.equal(replies.length, 2)
})

test('no restringe el generador de QR ni otros comandos', async () => {
  const m = { reply: async () => assert.fail('No debe rechazar este comando') }
  assert.equal(await blockSubbotCommand('qr', [], false, m), false)
  assert.equal(await blockSubbotCommand('staff', [], false, m), false)
})
