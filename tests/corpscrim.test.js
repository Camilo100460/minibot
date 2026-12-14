import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

test('envía y reintenta la hoja del scrim al creador con los equipos registrados', async t => {
  const anterior = process.cwd()
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'pain-scrim-test-'))
  process.chdir(carpeta)
  t.after(() => {
    process.chdir(anterior)
    fs.rmSync(carpeta, { recursive: true, force: true })
  })

  const { default: handler } = await import('../plugins/corpscrim.js')
  const { default: sharp } = await import('../lib/sharp.js')
  const logo = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#ffffff' } }).png().toBuffer()
  const enviados = []
  let falloPrivado = false
  const conn = {
    decodeJid: jid => jid,
    async sendMessage(chat, contenido) {
      if (contenido.document && falloPrivado) throw new Error('privado bloqueado')
      enviados.push({ chat, contenido })
    }
  }
  const mensaje = (sender, texto = '') => ({
    chat: 'grupo@g.us',
    sender,
    text: texto,
    key: { id: 'test', participant: sender },
    replies: [],
    async reply(text) { this.replies.push(text) }
  })
  const ejecutar = (m, command, args = [], isOwner = false) =>
    handler(m, { conn, command, args, isOwner })

  const creador = 'creador@s.whatsapp.net'
  const inicio = mensaje(creador)
  await ejecutar(inicio, 'iniciarscrim', ['4'], true)
  assert.match(inicio.replies[0], /\.scrim1/)

  const nombres = ['Águilas', 'Equipo; "A"', '=1+1', ...Array.from({ length: 9 }, (_, i) => `Equipo ${i + 4}`)]
  for (const [i, nombre] of nombres.entries()) {
    const registro = mensaje('jugador@s.whatsapp.net', `.scrim1 ${nombre}`)
    registro.msg = { mimetype: 'image/png', caption: `.scrim1 ${nombre}` }
    registro.download = async () => logo
    await ejecutar(registro, 'scrim1', i === 1 ? [] : [nombre])
    if (i < 11) assert.equal(enviados.filter(e => e.contenido.document).length, 0)
  }

  const documentos = enviados.filter(e => e.contenido.document)
  assert.equal(documentos.length, 1)
  assert.equal(documentos[0].chat, creador)
  assert.equal(documentos[0].contenido.mimetype, 'text/csv')
  const csv = documentos[0].contenido.document.toString('utf8')
  assert.ok(csv.startsWith('\ufeffN.º;Equipo\r\n'))
  assert.match(csv, /1;"Águilas"/)
  assert.match(csv, /2;"Equipo; ""A"""/)
  assert.match(csv, /3;"'=1\+1"/)
  assert.match(csv, /12;"Equipo 12"/)

  falloPrivado = true
  const fallo = mensaje(creador)
  await ejecutar(fallo, 'hojascrim', [], true)
  assert.match(fallo.replies[0], /No pude enviar.*\.hojascrim/s)
  falloPrivado = false
  const reintento = mensaje('otro-admin@s.whatsapp.net')
  await ejecutar(reintento, 'hojascrim', [], true)
  assert.equal(enviados.filter(e => e.contenido.document).length, 2)
  assert.equal(enviados.at(-1).chat, creador)

  const actualizacion = mensaje('jugador@s.whatsapp.net')
  actualizacion.msg = { mimetype: 'image/png' }
  actualizacion.download = async () => logo
  await ejecutar(actualizacion, 'scrim1', [nombres[0]])
  assert.equal(enviados.filter(e => e.contenido.document).length, 2)

  const archivo = path.join(carpeta, 'scrim-data', 'grupo_g_us.json')
  const estado = JSON.parse(fs.readFileSync(archivo, 'utf8'))
  delete estado.creador
  fs.writeFileSync(archivo, JSON.stringify(estado))
  const antiguo = mensaje(creador)
  await ejecutar(antiguo, 'hojascrim', [], true)
  assert.match(antiguo.replies[0], /No se guardó el creador/)
  assert.equal(enviados.filter(e => e.contenido.document).length, 2)

  estado.creador = creador
  delete estado.equipos[Object.keys(estado.equipos).at(-1)]
  fs.writeFileSync(archivo, JSON.stringify(estado))
  falloPrivado = true
  const ultimo = mensaje('jugador@s.whatsapp.net')
  ultimo.msg = { mimetype: 'image/png' }
  ultimo.download = async () => logo
  await ejecutar(ultimo, 'scrim1', [nombres.at(-1)])
  assert.match(ultimo.replies.join('\n'), /No pude enviar.*\.hojascrim/s)
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(archivo, 'utf8')).equipos).length, 12)
  falloPrivado = false
  await ejecutar(mensaje(creador), 'hojascrim', [], true)
  assert.equal(enviados.filter(e => e.contenido.document).length, 3)
  assert.equal(enviados.at(-1).chat, creador)
})
