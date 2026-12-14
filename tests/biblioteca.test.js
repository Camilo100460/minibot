import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createLibraryHandler } from '../plugins/biblioteca.js'

async function fixture(t, books = []) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'pain-biblioteca-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const index = path.join(directory, 'catalogo.json')
  await writeFile(index, JSON.stringify({ version: 1, books }))
  const replies = []
  const sent = []
  const m = { chat: 'chat', reply: async text => { replies.push(text) } }
  const conn = { sendMessage: async (...args) => { sent.push(args) } }
  return { directory, index, replies, sent, m, conn, handler: createLibraryHandler(directory, index) }
}

test('muestra categorías y permite consultar una por nombre sin tildes', async t => {
  const env = await fixture(t, [
    { id: 8, filename: 'Libro A.pdf', category: 'Educación y actividades' },
    { id: 3, filename: 'Libro B.pdf', category: 'Novela y literatura' }
  ])
  for (const name of ['Libro A.pdf', 'Libro B.pdf', 'Nuevo.PDF', 'no es libro.exe']) await writeFile(path.join(env.directory, name), '')
  await mkdir(path.join(env.directory, 'carpeta.pdf'))
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca', usedPrefix: '#' })
  assert.equal(env.replies.length, 1)
  assert.match(env.replies[0], /3 libros/)
  assert.match(env.replies[0], /Educación y actividades \(1\)/)
  assert.match(env.replies[0], /Sin clasificar \(1\)/)
  assert.doesNotMatch(env.replies[0], /Libro A|Nuevo/)
  env.replies.length = 0
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca', args: ['EDUCACION', 'Y', 'ACTIVIDADES'], usedPrefix: '#' })
  assert.match(env.replies[0], /8\. Libro A/)
  assert.match(env.replies[0], /#libro <número o nombre>/)
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca', args: ['inexistente'] })
  assert.match(env.replies.pop(), /Categoría no encontrada/)
})

test('las listas extensas de una categoría se dividen sin omitir libros', async t => {
  const env = await fixture(t)
  const names = Array.from({ length: 160 }, (_, i) => `Libro ${String(i).padStart(3, '0')} nombre extenso.pdf`)
  for (const name of names) await writeFile(path.join(env.directory, name), '')
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca', args: ['Sin', 'clasificar'] })
  assert.ok(env.replies.length > 1)
  assert.ok(env.replies.every(text => text.length <= 3500))
  const lines = env.replies.flatMap(text => text.split('\n').filter(line => /^\d+\. /.test(line)))
  assert.equal(lines.length, names.length)
  for (const name of names) assert.equal(lines.filter(line => line.endsWith(name.slice(0, -4))).length, 1)
})

test('envía por número o nombre y muestra números al existir ambigüedad', async t => {
  const env = await fixture(t, [
    { id: 42, filename: 'Hábitos atómicos.pdf', category: 'Bienestar' },
    { id: 12, filename: 'Hábitos para siempre.pdf', category: 'Bienestar' },
    { id: 99, filename: '1.pdf', category: 'Sin clasificar' }
  ])
  for (const name of ['Hábitos atómicos.pdf', 'Hábitos para siempre.pdf', '1.pdf']) await writeFile(path.join(env.directory, name), '')
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['42'] })
  assert.deepEqual(env.sent[0], ['chat', {
    document: { url: path.join(env.directory, 'Hábitos atómicos.pdf') },
    mimetype: 'application/pdf', fileName: 'Hábitos atómicos.pdf'
  }, { quoted: env.m }])
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['HABITOS', 'ATOMICOS.pdf'] })
  assert.equal(env.sent[1][1].fileName, 'Hábitos atómicos.pdf')
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['habitos'] })
  assert.match(env.replies.pop(), /42\. Hábitos atómicos[\s\S]*12\. Hábitos para siempre/)
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['1'] })
  assert.match(env.replies.pop(), /No encontré/)
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['1.pdf'] })
  assert.equal(env.sent[2][1].fileName, '1.pdf')
})

test('conserva números al añadir, quitar y recuperar archivos y al recrear el handler', async t => {
  const env = await fixture(t)
  await writeFile(path.join(env.directory, 'Zeta.pdf'), '')
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca' })
  let catalog = JSON.parse(await readFile(env.index, 'utf8'))
  assert.equal(catalog.books[0].id, 1)
  await unlink(path.join(env.directory, 'Zeta.pdf'))
  await writeFile(path.join(env.directory, 'Alfa.pdf'), '')
  const restarted = createLibraryHandler(env.directory, env.index)
  await restarted(env.m, { conn: env.conn, command: 'libro', args: ['1'] })
  assert.match(env.replies.pop(), /No encontré/)
  catalog = JSON.parse(await readFile(env.index, 'utf8'))
  assert.deepEqual(catalog.books.map(book => [book.filename, book.id]), [['Zeta.pdf', 1], ['Alfa.pdf', 2]])
  await writeFile(path.join(env.directory, 'Zeta.pdf'), '')
  await restarted(env.m, { conn: env.conn, command: 'libro', args: ['1'] })
  assert.equal(env.sent[0][1].fileName, 'Zeta.pdf')
  await restarted(env.m, { conn: env.conn, command: 'libro', args: ['2'] })
  assert.equal(env.sent[1][1].fileName, 'Alfa.pdf')
})

test('las solicitudes concurrentes no asignan números duplicados', async t => {
  const env = await fixture(t)
  for (let i = 0; i < 10; i++) await writeFile(path.join(env.directory, `Libro ${i}.pdf`), '')
  await Promise.all(Array.from({ length: 10 }, () => env.handler(env.m, { conn: env.conn, command: 'biblioteca' })))
  const catalog = JSON.parse(await readFile(env.index, 'utf8'))
  assert.equal(catalog.books.length, 10)
  assert.equal(new Set(catalog.books.map(book => book.id)).size, 10)
  assert.equal(new Set(catalog.books.map(book => book.filename)).size, 10)
})

test('encuentra archivos en carpetas, conserva IDs y clasifica libros nuevos', async t => {
  const env = await fixture(t, [{ id: 42, filename: 'Libro.pdf', category: 'Ciencia' }])
  await mkdir(path.join(env.directory, 'Ciencia'))
  await mkdir(path.join(env.directory, 'Historia'))
  await writeFile(path.join(env.directory, 'Ciencia', 'Libro.pdf'), '')
  await writeFile(path.join(env.directory, 'Historia', 'Nuevo.pdf'), '')
  await writeFile(path.join(env.directory, 'Raiz.pdf'), '')
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca' })
  assert.match(env.replies[0], /Ciencia \(1\)/)
  assert.match(env.replies[0], /Historia \(1\)/)
  assert.match(env.replies[0], /Sin clasificar \(1\)/)
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['42'] })
  assert.equal(env.sent[0][1].document.url, path.join(env.directory, 'Ciencia', 'Libro.pdf'))
  const catalog = JSON.parse(await readFile(env.index, 'utf8'))
  assert.equal(catalog.books.find(book => book.filename === 'Libro.pdf').id, 42)
  assert.equal(catalog.books.find(book => book.filename === 'Nuevo.pdf').category, 'Historia')
  assert.equal(catalog.books.find(book => book.filename === 'Raiz.pdf').category, 'Sin clasificar')
})

test('registra y envía todos los formatos con tipo MIME correcto y números estables', async t => {
  const env = await fixture(t, [{ id: 8, filename: 'Existente.pdf', category: 'General' }])
  const formats = {
    epub: 'application/epub+zip',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    txt: 'text/plain',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    zip: 'application/zip'
  }
  await mkdir(path.join(env.directory, 'Documentos'))
  await writeFile(path.join(env.directory, 'Existente.pdf'), '')
  for (const extension of Object.keys(formats)) await writeFile(path.join(env.directory, 'Documentos', `Archivo.${extension.toUpperCase()}`), '')
  await writeFile(path.join(env.directory, 'ignorado.exe'), '')
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca', args: ['Documentos'] })
  for (const extension of Object.keys(formats)) assert.match(env.replies[0], new RegExp(`Archivo \\[${extension.toUpperCase()}\\]`))
  const catalog = JSON.parse(await readFile(env.index, 'utf8'))
  assert.equal(catalog.books.length, 8)
  assert.equal(catalog.books.find(book => book.filename === 'Existente.pdf').id, 8)
  assert.equal(new Set(catalog.books.map(book => book.id)).size, 8)
  for (const [extension, mime] of Object.entries(formats)) {
    const book = catalog.books.find(item => item.filename === `Archivo.${extension.toUpperCase()}`)
    assert.equal(book.category, 'Documentos')
    await env.handler(env.m, { conn: env.conn, command: 'libro', args: [String(book.id)] })
    assert.equal(env.sent.at(-1)[1].mimetype, mime)
    assert.equal(env.sent.at(-1)[1].fileName, book.filename)
    assert.equal(env.sent.at(-1)[1].document.url, path.join(env.directory, 'Documentos', book.filename))
  }
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['archivo.epub'] })
  assert.equal(env.sent.at(-1)[1].fileName, 'Archivo.EPUB')
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['Archivo'] })
  assert.match(env.replies.at(-1), /Encontré 7 libros/)
  assert.match(env.replies.at(-1), /Archivo \[EPUB\]/)
  const chosen = catalog.books.find(book => book.filename === 'Archivo.EPUB')
  await unlink(path.join(env.directory, 'Documentos', chosen.filename))
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: [String(chosen.id)] })
  assert.match(env.replies.at(-1), /No encontré/)
  await writeFile(path.join(env.directory, 'Documentos', chosen.filename), '')
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: [String(chosen.id)] })
  assert.equal(env.sent.at(-1)[1].fileName, chosen.filename)
})

test('rechaza duplicados entre carpetas sin alterar el catálogo', async t => {
  const env = await fixture(t, [{ id: 4, filename: 'Libro.pdf', category: 'Ciencia' }])
  await mkdir(path.join(env.directory, 'Ciencia'))
  await writeFile(path.join(env.directory, 'Ciencia', 'Libro.pdf'), 'primero')
  await writeFile(path.join(env.directory, 'libro.pdf'), 'distinto')
  const original = await readFile(env.index, 'utf8')
  const originalError = console.error
  console.error = () => {}
  t.after(() => { console.error = originalError })
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca' })
  assert.match(env.replies.pop(), /No pude acceder/)
  assert.equal(await readFile(env.index, 'utf8'), original)
})

test('detecta archivos nuevos sin reiniciar incluso con copias idénticas', async t => {
  const env = await fixture(t, [{ id: 8, filename: 'Libro.pdf', category: 'Ciencia' }])
  await mkdir(path.join(env.directory, 'Ciencia'))
  await mkdir(path.join(env.directory, 'Otra'))
  await writeFile(path.join(env.directory, 'Ciencia', 'Libro.pdf'), 'mismo contenido')
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca' })
  await writeFile(path.join(env.directory, 'Otra', 'Libro.pdf'), 'mismo contenido')
  await writeFile(path.join(env.directory, 'Ciencia', 'Nuevo.epub'), 'nuevo')
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['Nuevo'] })
  assert.equal(env.sent[0][1].fileName, 'Nuevo.epub')
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['8'] })
  assert.equal(env.sent[1][1].document.url, path.join(env.directory, 'Ciencia', 'Libro.pdf'))
  const catalog = JSON.parse(await readFile(env.index, 'utf8'))
  assert.deepEqual(catalog.books.map(book => [book.id, book.filename]), [[8, 'Libro.pdf'], [9, 'Nuevo.epub']])
})

test('informa argumentos faltantes, biblioteca vacía y errores de catálogo y envío', async t => {
  const env = await fixture(t)
  const originalError = console.error
  console.error = () => {}
  t.after(() => { console.error = originalError })
  await env.handler(env.m, { conn: env.conn, command: 'libro', usedPrefix: '#' })
  assert.match(env.replies.pop(), /#libro/)
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca' })
  assert.match(env.replies.pop(), /no contiene/)
  await writeFile(path.join(env.directory, 'Libro.pdf'), '')
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['..\\secreto'] })
  assert.match(env.replies.pop(), /No encontré/)
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['.pdf'] })
  assert.match(env.replies.pop(), /Indica el nombre/)
  env.conn.sendMessage = async () => { throw new Error('fallo de envío') }
  await env.handler(env.m, { conn: env.conn, command: 'libro', args: ['Libro'] })
  assert.match(env.replies.pop(), /No pude enviar/)
  await writeFile(env.index, '{ invalid')
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca' })
  assert.match(env.replies.pop(), /No pude acceder/)
  assert.equal(await readFile(env.index, 'utf8'), '{ invalid')
  await unlink(env.index)
  await env.handler(env.m, { conn: env.conn, command: 'biblioteca' })
  assert.match(env.replies.pop(), /No pude acceder/)
})
