import fs from 'node:fs'
import sharp from '../lib/sharp.js'
import { CARD_WIDTH, CARD_HEIGHT, DEFAULT_AVATAR, getDisplayName, getAvatar, makeRoundAvatar, makeCardSvg } from '../lib/card-render.js'

const LOVE_BACKGROUND = './imagen-love.jpg'

function loveScore() {
  return Math.floor(Math.random() * 100) + 1
}

function makeLoveCardSvg(score, firstName, secondName, includeBackground = true) {
  const { title, message } = getResult(score)
  return makeCardSvg({ score, title, message, firstName, secondName, includeBackground })
}

const RESULTS = {
  80: [
    { title: 'ALMAS GEMELAS 💖', message: '¡Una conexión llena de química!' },
    { title: 'FIDELIDAD SOSPECHOSA 👁️👄👁️', message: 'Demasiado perfecto. Seguro ya borró el chat de WhatsApp y archivó a la amiguita antes de responder.' },
    { title: 'INSEPARABLES... POR AHORA 😈', message: 'Van súper bien, pero no te descuides o terminas con unos cuernos que no te dejan entrar por la puerta.' },
    { title: 'SANTO/A PERO CON ANTECEDENTES 😇', message: 'Tiene una cara de ángel brutal, pero su historial de chatear a las 2:00 AM dice todo lo contrario.' },
    { title: 'ALMAS GEMELAS EN LA TRAICIÓN 🐍', message: 'Se entienden de maravilla porque los dos son igual de tóxicos y mañosos.' }
  ],
  60: [
    { title: 'AMOR CON CHISPA 💕', message: 'Hay química para dejarla crecer.' },
    { title: 'AMOR CON SANCHO / SANCHA 💕🍿', message: 'Hay química y futuro... siempre y cuando el/la tercero/a en discordia no llame el fin de semana.' },
    { title: 'CUERNOS EN POTENCIA 🦌', message: 'Hay conexión, pero en la fiesta adecuada y con suficiente alcohol, la fidelidad pasa a segundo plano.' },
    { title: 'PERFIL FALSO DETECTADO 🕵️‍♂️', message: 'La relación promete. Ve preparando la cuenta secundaria de Instagram para cuando toque investigar.' },
    { title: 'FIDELIDAD CON FECHA DE VENCIMIENTO ⏳', message: 'Durarán fieles exactamente hasta el primer viaje de vacaciones con los amigos.' }
  ],
  40: [
    { title: 'UNA CHISPA POR DESCUBRIR ✨', message: 'Con paciencia, puede surgir algo bonito.' },
    { title: 'FUTURO CACHÓN / CACHONA 🦌✨', message: 'Hay potencial de que te pongan los cuernos. Ve comprando la crema para el dolor de cabeza.' },
    { title: "EL/LA 'MEJOR AMIGO/A' ATACA DE NUEVO 🤡", message: "Te va a decir 'no te preocupes, es como mi hermano/a', y ahí es donde empieza la tragedia." },
    { title: 'INFIEL DE MANUAL 👀🚩', message: 'Esa cara no engaña a nadie. Si no te la hace hoy viernes, te la hace el domingo en la tarde.' },
    { title: 'CUERNO ANUNCIADO 📢', message: 'Con suerte te enteras por un chisme de pasillo y no atrapándolos con las manos en la masa.' }
  ],
  20: [
    { title: 'OPUESTOS EN EL AMOR 👀', message: 'Son diferentes, pero eso puede atraerlos.' },
    { title: 'DESCONECTADO/A DE LA RED 📵', message: "Apaga el celular boca abajo por 'respeto'... y por pura supervivencia." },
    { title: "EL 'ES UN/A EX' NO EXISTE 👻", message: "Sigue hablando con el ex porque 'quedaron en buenos términos'. Prepárate para lo peor." },
    { title: 'AMOR DE TRES (SIN TU PERMISO) 🎭', message: 'Eres el personaje secundario en la historia de amor que tiene con otra persona.' },
    { title: 'CACHÓN PREMIADO 🏆', message: 'Te van a adornar la cabeza tan feo que vas a rayar el techo cada vez que camines.' }
  ],
  0: [
    { title: 'MEJOR COMO AMIGOS 💛', message: 'La amistad puede ser su mejor combinación.' },
    { title: 'EL CULITO DE REPUESTO 🚗', message: 'Ni para cachón/a sirves. Te tienen en la lista de espera mientras le ruegan al ex.' },
    { title: 'MEJOR COMO AMIGOS DE LEJOS 💛', message: 'Tranquilo/a, no te va a meter los cuernos... porque ni siquiera te va a dar la oportunidad de ser novios.' },
    { title: 'CERO QUÍMICA, PURO LLANTO 😭', message: "Aquí no hay amor ni pa' traición. Ni viéndote en la ruina te van a responder un mensaje." }
  ]
}

function getResult(score) {
  const tier = [80, 60, 40, 20, 0].find(min => score >= min)
  const pool = RESULTS[tier]
  return pool[Math.floor(Math.random() * pool.length)]
}

let handler = async (m, { conn }) => {
  const mentions = [...new Set((m.mentionedJid || []).map(jid => conn.decodeJid(jid)))]
  const quotedUser = m.quoted?.sender ? conn.decodeJid(m.quoted.sender) : null
  const target = mentions[0] || quotedUser

  if (mentions.length > 1) {
    if (mentions[0] === mentions[1]) return m.reply('Etiqueta a dos personas distintas para calcular su compatibilidad.')
  } else if (!target) {
    return m.reply('Menciona a dos personas, o menciona a una para compararla contigo. También puedes responder al mensaje de alguien con .love.')
  }

  const first = mentions.length > 1 ? mentions[0] : conn.decodeJid(m.sender)
  const second = mentions.length > 1 ? mentions[1] : target
  if (!first || !second) return m.reply('No pude identificar a las dos personas. Intenta mencionarlas de nuevo.')

  try {
    const score = loveScore()
    const [firstAvatar, secondAvatar, firstName, secondName] = await Promise.all([
      getAvatar(conn, first, DEFAULT_AVATAR),
      getAvatar(conn, second, DEFAULT_AVATAR),
      getDisplayName(conn, first, m),
      getDisplayName(conn, second, m)
    ])
    const [roundFirst, roundSecond] = await Promise.all([
      makeRoundAvatar(firstAvatar),
      makeRoundAvatar(secondAvatar)
    ])
    const hasCustomBackground = fs.existsSync(LOVE_BACKGROUND)
    const cardSvg = makeLoveCardSvg(score, firstName, secondName, !hasCustomBackground)
    const cardBase = hasCustomBackground
      ? await sharp(LOVE_BACKGROUND)
        .rotate()
        .resize(CARD_WIDTH, CARD_HEIGHT, { fit: 'cover' })
        .png()
        .toBuffer()
      : cardSvg
    const composites = [
      ...(hasCustomBackground ? [{ input: cardSvg, left: 0, top: 0 }] : []),
      { input: roundFirst, left: 124, top: 174 },
      { input: roundSecond, left: 520, top: 174 }
    ]
    const image = await sharp(cardBase)
      .composite(composites)
      .png()
      .toBuffer()

    return conn.sendMessage(m.chat, { image })
  } catch (error) {
    console.error('Error en calculadora del amor:', error)
    return m.reply('No pude crear la tarjeta ahora. Inténtalo de nuevo en un momento.')
  }
}

handler.help = ['love @persona1 @persona2', 'love @persona']
handler.tags = ['fun']
handler.command = ['love']
handler.group = true

export default handler