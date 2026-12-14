import test from 'node:test'
import assert from 'node:assert/strict'
import { allowsNoPrefix } from '../lib/command-prefix.js'

test('solo permite comandos sin prefijo en grupos donde está activado', () => {
  assert.equal(allowsNoPrefix(true, 'grupo', { grupo: true }), true)
  assert.equal(allowsNoPrefix(true, 'grupo', { grupo: false }), false)
  assert.equal(allowsNoPrefix(true, 'otro', { grupo: true }), false)
  assert.equal(allowsNoPrefix(true, 'grupo', undefined), false)
  assert.equal(allowsNoPrefix(false, 'grupo', { grupo: true }), false)
  assert.equal(allowsNoPrefix(true, 'grupo', { grupo: 'true' }), false)
})
