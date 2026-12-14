import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from '../lib/sharp.js'
import { findBotParticipant, jidsOverlap, participantJids, senderJidCandidates } from '../lib/group-participant.js'
import { CARD_WIDTH, CARD_HEIGHT, DEFAULT_AVATAR, getDisplayName, getAvatar, makeRoundAvatar, makeCardSvg, withTimeout } from '../lib/card-render.js'

const SHIP_BACKGROUNDS = ['../imagenship.jpeg', '../imagenship2.jpeg']
  .map(file => fileURLToPath(new URL(file, import.meta.url)))

const RESULTS = [
  { title: 'PAREJA IDEAL 💘', message: '¡El destino los puso en el mismo grupo por algo! Química total.' },
  { title: 'ALMAS GEMELAS 💖', message: 'Se entienden con solo mirarse. Esto ya es oficial, solo falta la fecha.' },
  { title: 'MATCH PERFECTO 💞', message: 'El algoritmo del amor no falla: ustedes dos están hechos el uno para el otro.' },
  { title: 'LOS DEL CHAT SE LO VEÍAN VENIR 👀', message: 'Todo el grupo lo sabía menos ustedes. Ya dejen de hacerse los locos.' },
  { title: 'CUPIDO TRABAJÓ HORAS EXTRA 🏹', message: 'Flecha directa al corazón. Ya no hay vuelta atrás, se les nota demasiado.' },
  { title: 'FIDELIDAD SOSPECHOSAMENTE PERFECTA 😇', message: 'Tan compatibles que da miedo. Ojalá nadie borre el chat ni archive a la amiguita.' }
]

function shipScore() {
  return Math.floor(Math.random() * 16) + 85
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)]
}

function bestJid(participant, conn) {
  const jids = participantJids(participant, conn)
  return jids.find(jid => jid.endsWith('@s.whatsapp.net')) || jids[0]
}

const backgroundCache = new Map()

function getBackground(file) {
  if (!backgroundCache.has(file)) {
    backgroundCache.set(file, sharp(file).rotate().resize(CARD_WIDTH, CARD_HEIGHT, { fit: 'cover' }).png().toBuffer()
      .catch(error => { backgroundCache.delete(file); throw error }))
  }
  return backgroundCache.get(file)
}

function safeName(conn, jid, m) {
  return withTimeout(getDisplayName(conn, jid, m), 2500).catch(() => 'Usuario')
}

let handler = async (m, { conn, participants = [] }) => {
  try {
    if (!participants.length) {
      const metadata = conn.chats?.[m.chat]?.metadata || await conn.groupMetadata(m.chat)
      participants = metadata?.participants || []
    }
    const senderIds = senderJidCandidates(m, conn)
    const bot = findBotParticipant(participants, conn)
    const botIds = bot ? participantJids(bot, conn) : []

    const candidates = participants.filter(p => {
      const ids = participantJids(p, conn)
      return ids.length && !jidsOverlap(ids, senderIds) && !jidsOverlap(ids, botIds)
    })
    if (!candidates.length) return m.reply('No hay nadie más en el grupo con quien emparejarte 💔')

    const partner = pick(candidates)
    const first = conn.decodeJid(m.sender)
    const second = bestJid(partner, conn)

    const score = shipScore()
    const result = pick(RESULTS)
    const background = pick(SHIP_BACKGROUNDS.filter(file => fs.existsSync(file)))
    const [firstAvatar, secondAvatar, firstName, secondName, backgroundBase] = await Promise.all([
      getAvatar(conn, first, DEFAULT_AVATAR),
      getAvatar(conn, second, DEFAULT_AVATAR),
      safeName(conn, first, m),
      safeName(conn, second, m),
      background ? getBackground(background) : null
    ])
    const [roundFirst, roundSecond] = await Promise.all([
      makeRoundAvatar(firstAvatar),
      makeRoundAvatar(secondAvatar)
    ])

    const cardSvg = makeCardSvg({
      score,
      title: result.title,
      subtitle: 'SU PAREJA IDEAL ES...',
      message: result.message,
      firstName,
      secondName,
      includeBackground: !backgroundBase
    })
    const image = await sharp(backgroundBase || cardSvg)
      .composite([
        ...(backgroundBase ? [{ input: cardSvg, left: 0, top: 0 }] : []),
        { input: roundFirst, left: 124, top: 174 },
        { input: roundSecond, left: 520, top: 174 }
      ])
      .jpeg({ quality: 85 })
      .toBuffer()

    const mentions = [first, partner.id || second].filter(Boolean)
    return conn.sendMessage(m.chat, {
      image,
      caption: `💘 @${first.split('@')[0]} y @${(partner.id || second).split('@')[0]} son pareja ideal`,
      mentions
    }, { quoted: m })
  } catch (error) {
    console.error('Error en ship:', error)
    return m.reply(`No pude crear la tarjeta ahora: ${error?.message || error}`)
  }
}

handler.help = ['ship']
handler.tags = ['fun']
handler.command = ['ship']
handler.group = true

export default handler
