import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, unlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createBookSearchHandler, findBooks } from '../plugins/buscalibro.js'
import { loadBooks } from '../plugins/biblioteca.js'

const books = [
  { id: 9, filename: '1.1. Harry Potter y la piedra filosofal.pdf', category: 'Novela' },
  { id: 135, filename: 'Harry Potter saga completa.pdf', category: 'Novela' },
  { id: 6, filename: 'El principito.pdf', category: 'Infantil' },
  { id: 7, filename: 'Hábitos atómicos.pdf', category: 'Bienestar' }
]

test('interpreta preguntas y nombres sin distinguir tildes o mayúsculas', () => {
  for (const question of ['¿Está Harry Potter?', 'tienen el libro de HARRY POTTER', 'harry potter', '¿puedes buscar harry potter por favor?']) {
    assert.deepEqual(findBooks(question, books).map(book => book.id), [9, 135])
  }
  assert.deepEqual(findBooks('El principito', books).map(book => book.id), [6])
  assert.deepEqual(findBooks('¿hay hábitos atomicos?', books).map(book => book.id), [7])
  assert.deepEqual(findBooks('libro inexistente', books), [])
})

test('distingue formatos en búsquedas y muestra los números de cada versión', async () => {
  const examples = [
    { id: 8, filename: 'Historia.pdf', category: 'General' },
    { id: 9, filename: 'Historia.EPUB', category: 'General' },
    { id: 10, filename: 'Historia.docx', category: 'General' }
  ]
  assert.deepEqual(findBooks('¿esta historia?', examples).map(book => book.id), [8, 9, 10])
  assert.deepEqual(findBooks('¿tienen historia.epub?', examples).map(book => book.id), [9])
  const replies = []
  await createBookSearchHandler(async () => examples)({ reply: async text => replies.push(text) }, { text: 'historia' })
  assert.match(replies[0], /9\. Historia \[EPUB\]/)
  assert.match(replies[0], /10\. Historia \[DOCX\]/)
  assert.match(replies[0], /\.libro 8/)
})

test('responde con identificadores reales y el prefijo correcto sin enviar archivos', async () => {
  const replies = []
  const handler = createBookSearchHandler(async () => books)
  await handler({ reply: async text => replies.push(text) }, { text: '¿está Harry Potter?', usedPrefix: '#' })
  assert.match(replies[0], /Encontré 2 libros/)
  assert.match(replies[0], /#libro 9/)
  assert.match(replies[0], /135\. Harry Potter saga completa/)
  await handler({ reply: async text => replies.push(text) }, { text: 'no existe' })
  assert.match(replies.pop(), /No encontré/)
  await handler({ reply: async text => replies.push(text) }, { text: '' })
  assert.match(replies.pop(), /buscalibro/)
})

test('envía automáticamente la única coincidencia disponible', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pain-buscalibro-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const folder = path.join(dir, 'Novela')
  await mkdir(folder)
  const index = path.join(dir, 'catalogo.json')
  await writeFile(index, JSON.stringify({ version: 1, books: books.slice(0, 2) }))
  await writeFile(path.join(folder, books[0].filename), '')
  await writeFile(path.join(folder, books[1].filename), '')
  await unlink(path.join(folder, books[1].filename))
  const replies = []
  const sent = []
  const message = { chat: 'grupo', reply: async text => replies.push(text) }
  const conn = { sendMessage: async (...args) => sent.push(args) }
  await createBookSearchHandler(() => loadBooks(dir, index))(
    message, { conn, text: 'esta harry potter' })
  assert.deepEqual(sent, [['grupo', {
    document: { url: path.join(folder, books[0].filename) },
    mimetype: 'application/pdf',
    fileName: books[0].filename
  }, { quoted: message }]])
  assert.deepEqual(replies, [])
})

test('envía la versión EPUB elegida y avisa si falla el envío', async t => {
  const book = { id: 9, filename: 'Historia.epub', category: 'General', location: 'historia.epub' }
  const sent = []
  const replies = []
  const message = { chat: 'grupo', reply: async text => replies.push(text) }
  const handler = createBookSearchHandler(async () => [book])
  await handler(message, { text: 'historia.epub', conn: { sendMessage: async (...args) => sent.push(args) } })
  assert.equal(sent[0][1].mimetype, 'application/epub+zip')
  assert.equal(sent[0][1].fileName, book.filename)
  const originalError = console.error
  console.error = () => {}
  t.after(() => { console.error = originalError })
  await handler(message, { text: 'historia', conn: { sendMessage: async () => { throw new Error('error') } } })
  assert.match(replies.pop(), /No pude enviar/)
})
test('informa los errores de catálogo y pagina resultados largos', async t => {
  const replies = []
  const m = { reply: async text => replies.push(text) }
  const originalError = console.error
  console.error = () => {}
  t.after(() => { console.error = originalError })
  await createBookSearchHandler(async () => { throw new Error('fallo') })(m, { text: 'libro' })
  assert.match(replies.pop(), /No pude consultar/)
  const many = Array.from({ length: 150 }, (_, i) => ({ id: i + 1, filename: `Libro ejemplo ${i} texto extenso.pdf`, category: 'Novela' }))
  await createBookSearchHandler(async () => many)(m, { text: 'ejemplo' })
  assert.ok(replies.length > 1)
  assert.ok(replies.every(message => message.length <= 3500))
  assert.equal(replies.flatMap(message => message.split('\n')).filter(line => /^\d+\. Libro ejemplo/.test(line)).length, 150)
})

test('usa el catálogo del plugin activo al recargarse sin reiniciar el proceso', async t => {
  const original = global.plugins
  t.after(() => { global.plugins = original })
  const newerBook = { id: 42, filename: 'Libro reciente.pdf', category: 'Novela', location: 'nuevo.pdf' }
  global.plugins = { 'biblioteca.js': { handler: { loadBooks: async () => [newerBook] } } }
  const sent = []
  await createBookSearchHandler()({ chat: 'grupo', reply: async () => {} }, {
    conn: { sendMessage: async (...args) => sent.push(args) },
    text: 'libro reciente'
  })
  assert.equal(sent[0][1].fileName, 'Libro reciente.pdf')
})
