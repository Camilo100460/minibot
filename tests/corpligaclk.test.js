import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

test('registra equipos, pregunta al creador por privado y avanza las tres rondas', async t => {
  const anterior = process.cwd()
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'pain-liga-test-'))
  process.chdir(carpeta)
  t.after(() => {
    process.chdir(anterior)
    fs.rmSync(carpeta, { recursive: true, force: true })
  })

  const { default: handler } = await import('../plugins/corpligaclk.js')
  const { default: sharp } = await import('../lib/sharp.js')
  const logo = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#ffffff' } }).png().toBuffer()
  const grupo = '12345@g.us'
  const creador = '111@s.whatsapp.net'
  const enviados = []
  const preguntas = []
  let bloquearPrivado = false
  const conn = {
    decodeJid: jid => jid,
    async sendMessage(chat, contenido) { enviados.push({ chat, contenido }) },
    async sendButtonsLia(chat, texto, pie, botones) {
      if (bloquearPrivado) throw new Error('privado bloqueado')
      preguntas.push({ chat, texto, pie, botones })
    }
  }
  const mensaje = (sender = creador, chat = grupo) => ({
    chat, sender, key: { id: 'm', participant: sender }, text: '', replies: [],
    async reply(text) { this.replies.push(text) }
  })
  const ejecutar = (m, command, args = [], isOwner = false) => handler(m, { conn, command, args, isOwner })
  const estado = () => JSON.parse(fs.readFileSync(path.join(carpeta, 'scrim-data', 'llaves_12345_g_us.json'), 'utf8'))
  const responder = (id, sender = creador, chat = sender) =>
    handler.all({ text: id, sender, chat, isGroup: false }, { conn })
  const estilo = texto => [...texto].map(c => {
    const n = c.codePointAt(0)
    if (n >= 65 && n <= 90) return String.fromCodePoint(0x1D5D4 + n - 65)
    if (n >= 97 && n <= 122) return String.fromCodePoint(0x1D5EE + n - 97)
    if (n >= 48 && n <= 57) return String.fromCodePoint(0x1D7EC + n - 48)
    return c
  }).join('')
  const verificarAvisos = (desde, titulo, equipos, resultados, siguiente) => {
    const nuevos = enviados.slice(desde).filter(e => e.chat === grupo && e.contenido.text)
    const avisos = nuevos.filter(e => e.contenido.text.includes(titulo))
    assert.equal(avisos.length, resultados.length)
    const ganadores = resultados.map((resultado, i) => equipos[i * 2 + resultado - 1])
    avisos.forEach((aviso, i) => {
      assert.ok(aviso.contenido.text.includes(estilo(ganadores[i].nombre)))
      assert.ok(aviso.contenido.text.includes(`@${ganadores[i].owner.split('@')[0]}`))
      assert.deepEqual(aviso.contenido.mentions, [ganadores[i].owner])
      assert.match(aviso.contenido.text, siguiente)
    })
    const indiceSiguiente = nuevos.findIndex(e => e.contenido.text.includes('*SEMIFINALES*') || e.contenido.text.includes('MATCH DE LA FINAL'))
    assert.ok(indiceSiguiente > nuevos.indexOf(avisos.at(-1)))
  }

  const inicio = mensaje()
  inicio.key.participant = '987@lid'
  inicio.key.participantAlt = creador
  await ejecutar(inicio, 'ligaabrir', [], true)
  assert.equal(estado().creador, creador)
  for (let i = 1; i <= 8; i++) {
    const m = mensaje(`${i + 200}@s.whatsapp.net`)
    m.msg = { mimetype: 'image/png' }
    m.download = async () => logo
    if (i === 1) m.msg.caption = '.ligaequipo Equipo 1'
    await ejecutar(m, i % 2 ? 'ligaequipo' : 'ligaclk', i === 1 ? [] : [`Equipo ${i}`])
    if (i < 8) assert.equal(preguntas.length, 0)
  }
  assert.equal(estado().equipos.length, 8)
  assert.ok(estado().equipos.some(e => e.nombre === 'Equipo 1'))
  assert.equal(preguntas.length, 1)
  assert.equal(preguntas[0].chat, creador)
  assert.deepEqual(preguntas[0].botones.map(b => b.text), estado().equipos.slice(0, 2).map(e => e.nombre))
  assert.ok(enviados.some(e => e.chat === grupo && e.contenido.text?.includes('PRIMERA RONDA')))

  const primerBoton = preguntas[0].botones[0].id
  assert.ok(preguntas[0].texto.includes(grupo))
  const intruso = mensaje('999@s.whatsapp.net')
  intruso.msg = { mimetype: 'image/png' }
  intruso.download = async () => logo
  await ejecutar(intruso, 'ligaclk', [estado().equipos[0].nombre])
  assert.match(intruso.replies[0], /otra persona/)
  await responder(primerBoton, '222@s.whatsapp.net')
  assert.equal(estado().preguntas.respuestas.length, 0)
  await responder(primerBoton, '222@s.whatsapp.net', creador)
  assert.equal(estado().preguntas.respuestas.length, 0)
  await handler.all({ text: primerBoton, sender: creador, chat: grupo, isGroup: true }, { conn })
  assert.equal(estado().preguntas.respuestas.length, 0)
  const estadoAntes = estado()
  for (const command of ['ligaganadores', 'llaves', 'resultadosliga']) {
    for (const sender of [creador, '222@s.whatsapp.net']) {
      const m = mensaje(sender)
      await ejecutar(m, command, ['1/2/1/1'], true)
      assert.match(m.replies[0], /botones.*privado/)
      assert.deepEqual(estado(), estadoAntes)
    }
  }
  const intentoReenvio = mensaje('222@s.whatsapp.net')
  await ejecutar(intentoReenvio, 'ligapregunta', [], true)
  assert.match(intentoReenvio.replies[0], /Solo la persona que creó/)
  assert.deepEqual(estado(), estadoAntes)
  await responder(primerBoton, '987@lid')
  assert.equal(estado().preguntas.respuestas.length, 1)
  await responder(primerBoton)
  assert.equal(estado().preguntas.respuestas.length, 1)

  bloquearPrivado = true
  await responder(preguntas.at(-1).botones[1].id)
  assert.equal(estado().preguntas.respuestas.length, 2)
  assert.ok(enviados.some(e => e.chat === grupo && e.contenido.text?.includes('.ligapregunta')))
  bloquearPrivado = false
  await ejecutar(mensaje(), 'ligapregunta')
  assert.match(preguntas.at(-1).texto, /Llave 3/)

  await responder(preguntas.at(-1).botones[0].id)
  const antesRonda1 = enviados.length
  await responder(preguntas.at(-1).botones[1].id)
  assert.deepEqual(estado().resultados[1], [1, 2, 1, 2])
  assert.equal(estado().ronda, 2)
  verificarAvisos(antesRonda1, 'RESULTADO PRIMERA RONDA', estado().equipos, [1, 2, 1, 2], /Avanzó a Semifinales/)
  assert.match(preguntas.at(-1).texto, /Semifinal/)
  const ganadores = estado().equipos.filter((_, i) => [0, 3, 4, 7].includes(i))
  assert.deepEqual(preguntas.at(-1).botones.map(b => b.text), ganadores.slice(0, 2).map(e => e.nombre))
  await responder(preguntas.at(-1).botones[1].id)
  const antesSemifinal = enviados.length
  await responder(preguntas.at(-1).botones[0].id)
  assert.deepEqual(estado().resultados[2], [2, 1])
  assert.equal(estado().ronda, 3)
  verificarAvisos(antesSemifinal, 'RESULTADO SEMIFINAL', ganadores, [2, 1], /Avanzó a la Final/)
  assert.deepEqual(preguntas.at(-1).botones.map(b => b.text), [ganadores[1].nombre, ganadores[2].nombre])
  const antesFinal = enviados.length
  await responder(preguntas.at(-1).botones[0].id)
  assert.deepEqual(estado().resultados[3], [1])
  assert.equal(estado().activo, false)
  assert.ok(enviados.some(e => e.chat === grupo && e.contenido.text?.includes('RESULTADO FINAL')))
  const final = enviados.slice(antesFinal).filter(e => e.chat === grupo && e.contenido.text?.includes('RESULTADO FINAL'))
  assert.equal(final.length, 1)
  assert.ok(final[0].contenido.text.includes(estilo(ganadores[1].nombre)))
  assert.deepEqual(final[0].contenido.mentions, [ganadores[1].owner])
  assert.match(final[0].contenido.text, /\.ligacampeona/)

  const estadoFinal = estado()
  const deshacerIntruso = mensaje('222@s.whatsapp.net')
  await ejecutar(deshacerIntruso, 'ligadeshacer', [], true)
  assert.match(deshacerIntruso.replies[0], /Solo la persona que creó/)
  assert.deepEqual(estado(), estadoFinal)
  const botonFinalAntiguo = preguntas.at(-1).botones[1].id
  await ejecutar(mensaje(), 'ligadeshacer')
  assert.equal(estado().ronda, 3)
  assert.equal(estado().activo, true)
  assert.equal(preguntas.at(-1).chat, creador)
  assert.match(preguntas.at(-1).texto, /Final/)
  await responder(botonFinalAntiguo)
  assert.equal(estado().preguntas.respuestas.length, 0)
  await responder(preguntas.at(-1).botones[1].id)
  assert.deepEqual(estado().resultados[3], [2])
  assert.equal(estado().activo, false)

  const aliases = {
    ligaabrir: 'iniciarllaves',
    ligaequipo: 'ligaclk',
    ligapregunta: 'preguntarllaves',
    ligaquitar: 'quitarllave',
    ligafotos: 'presentacion',
    ligasorteo: 'sortearllaves',
    ligacruces: 'enfrentamientos',
    ligaganadores: 'llaves',
    ligacampeona: 'campeona',
    ligacuadro: 'cruces',
    ligadeshacer: 'borrarllaves',
    ligacerrar: 'finllaves',
    ligainfo: 'llavesversion',
    ligareglas: 'reglasliga',
    iniciarliga: 'iniciarllaves',
    inscribirequipoliga: 'ligaclk',
    preguntarganadoresliga: 'preguntarllaves',
    quitarequipoliga: 'quitarllave',
    presentacionliga: 'presentacion',
    sorteoliga: 'sortearllaves',
    enfrentamientosliga: 'enfrentamientos',
    resultadosliga: 'llaves',
    campeonaliga: 'campeona',
    cuadroliga: 'cruces',
    deshacerresultadoliga: 'borrarllaves',
    terminarliga: 'finllaves',
    versionliga: 'llavesversion'
  }
  for (const [actual, anterior] of Object.entries(aliases)) {
    assert.ok(handler.command.includes(actual))
    assert.ok(handler.command.includes(anterior))
    const nuevo = mensaje(creador, `${actual}-nuevo@g.us`)
    const viejo = mensaje(creador, `${actual}-viejo@g.us`)
    await ejecutar(nuevo, actual, [], true)
    await ejecutar(viejo, anterior, [], true)
    assert.ok(nuevo.replies.length > 0, `El comando ${actual} debe ejecutarse`)
    assert.deepEqual(nuevo.replies, viejo.replies, `${actual} y ${anterior} deben responder igual`)
  }
  assert.deepEqual(handler.help, [])

  const otroGrupo = 'otro@g.us'
  const otroCreador = '333@s.whatsapp.net'
  const inicioLid = mensaje('123@lid', otroGrupo)
  inicioLid.senderPn = otroCreador
  await ejecutar(inicioLid, 'ligaabrir', [], true)
  const rutaOtro = path.join(carpeta, 'scrim-data', 'llaves_otro_g_us.json')
  assert.equal(JSON.parse(fs.readFileSync(rutaOtro, 'utf8')).creador, otroCreador)
  for (let i = 1; i <= 8; i++) {
    const m = mensaje(`${i + 300}@s.whatsapp.net`, otroGrupo)
    m.msg = { mimetype: 'image/png' }
    m.download = async () => logo
    await ejecutar(m, 'ligaequipo', [`Equipo ${i}`])
  }
  assert.equal(preguntas.at(-1).chat, otroCreador)
  const botonOtro = preguntas.at(-1).botones[0].id
  await responder(botonOtro, creador)
  assert.equal(JSON.parse(fs.readFileSync(rutaOtro, 'utf8')).preguntas.respuestas.length, 0)
  await responder(botonOtro, '123@lid')
  assert.equal(JSON.parse(fs.readFileSync(rutaOtro, 'utf8')).preguntas.respuestas.length, 1)
  assert.deepEqual(estado().resultados[3], [2])
})
