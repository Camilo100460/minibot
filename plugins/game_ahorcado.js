const random = max => Math.floor(Math.random() * max)
const pick = arr => arr[random(arr.length)]
const normalizar = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const MAX_INTENTOS = 6
const TIEMPO_MAXIMO = 10 * 60 * 1000
const juegos = new Map()

const PALABRAS = [
  'gato', 'perro', 'pájaro', 'elefante', 'tigre', 'ballena', 'mariposa', 'tortuga',
  'conejo', 'rana', 'pulpo', 'ardilla', 'jirafa', 'cocodrilo', 'pingüino', 'delfín',
  'serpiente', 'hámster', 'mosquito', 'abeja', 'televisión', 'computadora', 'botsito',
  'reggaeton', 'economía', 'electrónica', 'facebook', 'whatsapp', 'instagram', 'tiktok',
  'milanesa', 'presidente', 'bot', 'películas'
]

const ETAPAS = [
  '  ____\n  |  |\n  |\n  |\n  |\n _|_',
  '  ____\n  |  |\n  |  O\n  |\n  |\n _|_',
  '  ____\n  |  |\n  |  O\n  |  |\n  |\n _|_',
  '  ____\n  |  |\n  |  O\n  | /|\n  |\n _|_',
  '  ____\n  |  |\n  |  O\n  | /|\\\n  |\n _|_',
  '  ____\n  |  |\n  |  O\n  | /|\\\n  | /\n _|_',
  '  ____\n  |  |\n  |  O\n  | /|\\\n  | / \\\n _|_'
]

const ocultarPalabra = (palabra, adivinadas) =>
  [...palabra].map(l => (adivinadas.includes(normalizar(l)) ? l : '_')).join(' ')

const dibujo = intentos => '```\n' + ETAPAS[MAX_INTENTOS - intentos] + '\n```'

const estado = ({ palabra, adivinadas, intentos }) =>
  `${dibujo(intentos)}\n\n${ocultarPalabra(palabra, adivinadas)}\n\n` +
  `❤️ *Intentos restantes:* ${intentos}\n` +
  `🔤 *Letras usadas:* ${adivinadas.length ? adivinadas.join(', ') : 'ninguna'}`

let handler = async (m, { conn }) => {
  const actual = juegos.get(m.chat)
  if (actual && Date.now() - actual.ultimaJugada < TIEMPO_MAXIMO) {
    return m.reply(`⚠️ Ya hay un ahorcado en curso en este grupo. ¡Ayuden a terminarlo!\n\n${estado(actual)}`)
  }

  const juego = { palabra: pick(PALABRAS), adivinadas: [], intentos: MAX_INTENTOS, ultimaJugada: Date.now() }
  juegos.set(m.chat, juego)

  return m.reply(`🎮 *AHORCADO*\n\nEntre todos adivinen la palabra enviando una letra a la vez.\n\n${estado(juego)}`)
}

handler.all = async (m, { conn }) => {
  const juego = juegos.get(m.chat)
  if (!juego || m.fromMe) return

  if (Date.now() - juego.ultimaJugada >= TIEMPO_MAXIMO) {
    juegos.delete(m.chat)
    return
  }

  const letra = normalizar(String(m.text || '').trim())
  if (!/^[a-z]$/.test(letra)) return // ignora cualquier otro mensaje

  if (juego.adivinadas.includes(letra)) {
    return m.reply(`⚠️ Ya usaron la letra *${letra}*, prueben con otra.`)
  }

  juego.ultimaJugada = Date.now()
  juego.adivinadas.push(letra)
  if (!normalizar(juego.palabra).includes(letra)) juego.intentos--

  // Perdieron
  if (juego.intentos === 0) {
    juegos.delete(m.chat)
    return m.reply(`❌ ¡Perdieron! La palabra correcta era: *${juego.palabra}*\n\n${dibujo(0)}`)
  }

  // Ganó quien completó la palabra
  if (!ocultarPalabra(juego.palabra, juego.adivinadas).includes('_')) {
    const exp = juego.palabra.length >= 8 ? random(3500) : random(300)
    const user = global.db?.data?.users?.[m.sender]
    if (user) user.exp = (user.exp || 0) + exp
    juegos.delete(m.chat)
    return conn.sendMessage(m.chat, {
      text: `🥳 ¡Ganaron! Adivinaron la palabra *${juego.palabra}*.\n\n🏆 @${m.sender.split('@')[0]} puso la última letra y gana: *${exp} Exp*`,
      mentions: [m.sender]
    }, { quoted: m })
  }

  return m.reply(estado(juego))
}

handler.help = ['ahorcado']
handler.tags = ['game']
handler.command = ['ahorcado']
handler.register = true

export default handler