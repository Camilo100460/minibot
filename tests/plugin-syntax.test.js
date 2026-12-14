import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { checkPluginSyntax } from '../lib/plugin-syntax.js'

test('acepta los operadores de asignación lógica usados por los plugins', async () => {
  const source = 'export default function f(state) { state.a ||= {}; state.b ??= 1; state.c &&= 2 }'
  assert.equal(checkPluginSyntax(source, 'plugin.js'), undefined)
  const realPlugin = await readFile(new URL('../plugins/corpligaclk.js', import.meta.url))
  assert.equal(checkPluginSyntax(realPlugin, 'corpligaclk.js'), undefined)
})

test('sigue informando errores de sintaxis en plugins', () => {
  const error = checkPluginSyntax('export default function () { const = 1 }', 'incorrecto.js')
  assert.ok(error instanceof SyntaxError)
  assert.equal(error.line, 1)
  assert.match(error.annotated, /incorrecto\.js:1/)
})
