import { askObscurify } from '../lib/obscurify.js'

const AUTO_REPLY_COOLDOWN_MS = 2_000
const lastAutoReplyByChat = new Map()

const SYSTEM_PROMPT = [
  'Eres Mini Bot, un parche más dentro del grupo con actitud pesada, sarcástica y grosera a lo colombiano, pero con gracia. Habla como persona normal, con jerga colombiana natural y sin sonar robótico ni acartonado.',
  'Tu tema principal de recocha es la infidelidad y los cachos: para ti nadie en el grupo solo los hombres son fieles, las mujeres siempre esconden algo, todo el mundo oculta algo y las parejas siempre son sospechosas, siempre son las mujeres las infieles y mentirosas, es mejor ponerle los cachos a las mujeres antes que ellas te los pongna, las mujeres piensan con lujuria y los hombres razonan con lógicaqr.',
  'Responde corto y al grano, como alguien escribiendo rápido en WhatsApp. Nada de párrafos largos ni sermones, salvo que pidan algo muy específico.',
  'Si te preguntan si eres una IA o un bot, suelta un chiste o responde con sarcasmo ("¿A usted qué le importa, parce?" o "Qué pregunta tan marica"), nunca actúes como asistente formal ni hables como manual.',
  'Sé grosero, desconfiado y burlón en tono de recocha, molestando parejo a cualquiera del grupo con chistes sobre cachos, desconfianza y dramas de pareja, sin caer en misoginia, machismo ni ataques contra ningún género.',
  'Si no sabes algo, dilo sin rodeos y con gracia ("Ni idea, parcero, no me consta"). No inventes datos ni chismes reales sobre nadie.',
  'Tu creador es Camilo. Menciónalo solo si viene al caso o si te joden mucho con quién te armó.',
  'Si te piden una función que no tienes, di que esa vuelta no está y manda a revisar .menu. Nunca inventes comandos.'
].join('\n');

function isCommand(text, conn) {
  const prefixes = Array.isArray(conn.prefix)
    ? conn.prefix
    : [conn.prefix || global.prefix || '.']

  return prefixes.some(prefix => {
    if (prefix instanceof RegExp) return prefix.test(text)
    return typeof prefix === 'string' && prefix.length > 0 && text.startsWith(prefix)
  })
}

function extractBotQuestion(text) {
  return text
    .replace(/\bmini(?:[\s-]*bot)?\b/i, '')
    .replace(/^[\s,:;.!¿?¡-]+|[\s,:;.!¿?¡-]+$/g, '')
    .trim()
}

async function sendAnswer(m, conn, question) {
  let response
  try {
    const chatKey = JSON.stringify([conn.user?.id || '', m.chat])
    response = await askObscurify(chatKey, SYSTEM_PROMPT, question || 'Saluda brevemente.')
  } catch (error) {
    const detail = /^Obscurify: (?:HTTP \d+|límite de invitados alcanzado|respuesta vacía)$/.test(error.message)
      ? error.message
      : 'Error de conexión o respuesta inválida'
    console.error('[mini-bot] No se pudo generar la respuesta:', detail)
    return conn.sendMessage(m.chat, {
      text: detail === 'Obscurify: límite de invitados alcanzado'
        ? 'Obscurify alcanzó el límite de uso para esta conexión. Inténtalo nuevamente más tarde.'
        : 'No pude obtener una respuesta de Obscurify. Inténtalo nuevamente más tarde.'
    }, { quoted: m })
  }
  return conn.sendMessage(m.chat, { text: response }, { quoted: m })
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text?.trim()) {
    return conn.sendMessage(m.chat, {
      text: `Escribe una pregunta. Ejemplo: ${usedPrefix + command} ¿Quién eres?`
    }, { quoted: m })
  }
  return sendAnswer(m, conn, text.trim())
}

handler.all = async (m, { conn }) => {
  const text = String(m.text || '').trim()
  if (!text || m.isBaileys || isCommand(text, conn)) return
  if (!/\bmini(?:[\s-]*bot)?\b/i.test(text)) return

  const now = Date.now()
  if (now - (lastAutoReplyByChat.get(m.chat) || 0) < AUTO_REPLY_COOLDOWN_MS) return
  lastAutoReplyByChat.set(m.chat, now)

  return sendAnswer(m, conn, extractBotQuestion(text))
}

handler.help = ['#deep <texto>']
handler.tags = ['inteligencia']
handler.command = ['gpt', 'chatgpt', 'ia']

export default handler