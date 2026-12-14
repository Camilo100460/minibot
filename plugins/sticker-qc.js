import axios from 'axios'
import sharp from '../lib/sharp.js'
import { addExif } from '../lib/sticker.js'
import { resolveStickerMeta } from './stickers-sticker.js'

const SIZE = 512
const MAX_TEXT = 120
const MAX_LINES = 7
const CHARS_PER_LINE = 14
const FONT_SIZE = 44
const NAME_SIZE = 34
const LINE_HEIGHT = 54
const AVATAR = 84
const AVATAR_X = 6
const BUBBLE_X = 100
const BUBBLE_MAX = 406
const NAME_COLORS = ['#ff5e55', '#ffa145', '#d669ed', '#6fd172', '#44c5e0', '#59a7f5', '#ff6f9f']

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function wrapText(text, maxChars) {
  const lines = []
  for (const paragraph of text.split('\n')) {
    let current = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (word.length > maxChars) {
        if (current) lines.push(current)
        for (let i = 0; i < word.length; i += maxChars) lines.push(word.slice(i, i + maxChars))
        current = ''
        continue
      }
      const candidate = current ? `${current} ${word}` : word
      if (candidate.length <= maxChars) {
        current = candidate
      } else {
        lines.push(current)
        current = word
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

async function getAvatar(conn, who) {
  try {
    const url = await conn.profilePictureUrl(who, 'image')
    const { data } = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 })
    return await sharp(Buffer.from(data)).resize(AVATAR, AVATAR, { fit: 'cover' }).png().toBuffer()
  } catch {
    return null
  }
}

async function buildQuote(name, text, avatar) {
  let lines = wrapText(text, CHARS_PER_LINE)
  if (lines.length > MAX_LINES) {
    lines = lines.slice(0, MAX_LINES)
    lines[MAX_LINES - 1] = `${lines[MAX_LINES - 1].slice(0, -1)}…`
  }

  const shownName = name.slice(0, 16)
  const textWidth = Math.max(...lines.map(l => l.length)) * FONT_SIZE * 0.54
  const nameWidth = shownName.length * NAME_SIZE * 0.6
  const bubbleWidth = Math.round(Math.min(BUBBLE_MAX, Math.max(180, Math.max(textWidth, nameWidth) + 52)))
  const nameBaseline = 26 + NAME_SIZE * 0.8
  const textTop = 26 + NAME_SIZE + 12
  const bubbleHeight = Math.round(textTop + lines.length * LINE_HEIGHT + 8)
  const top = Math.max(0, Math.round((SIZE - bubbleHeight) / 2))
  const nameColor = NAME_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % NAME_COLORS.length]
  const tspans = lines
    .map((line, i) => `<tspan x="${BUBBLE_X + 26}" y="${Math.round(top + textTop + FONT_SIZE * 0.85 + i * LINE_HEIGHT)}">${escapeXml(line)}</tspan>`)
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
  <rect x="${BUBBLE_X}" y="${top}" width="${bubbleWidth}" height="${bubbleHeight}" rx="30" fill="#000000"/>
  <text x="${BUBBLE_X + 26}" y="${Math.round(top + nameBaseline)}" font-family="Arial" font-size="${NAME_SIZE}" font-weight="700" fill="${nameColor}">${escapeXml(shownName)}</text>
  <text font-family="Arial" font-size="${FONT_SIZE}" fill="#ffffff">${tspans}</text>
</svg>`

  const avatarTop = Math.max(0, Math.min(SIZE - AVATAR, top + bubbleHeight - AVATAR))
  let avatarLayer
  if (avatar) {
    const mask = Buffer.from(`<svg width="${AVATAR}" height="${AVATAR}"><circle cx="${AVATAR / 2}" cy="${AVATAR / 2}" r="${AVATAR / 2}"/></svg>`)
    avatarLayer = await sharp(avatar).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
  } else {
    const initial = escapeXml([...name][0]?.toUpperCase() || '?')
    avatarLayer = Buffer.from(`<svg width="${AVATAR}" height="${AVATAR}"><circle cx="${AVATAR / 2}" cy="${AVATAR / 2}" r="${AVATAR / 2}" fill="#6b7c85"/><text x="${AVATAR / 2}" y="${AVATAR / 2 + 15}" text-anchor="middle" font-family="Arial" font-size="42" font-weight="700" fill="#ffffff">${initial}</text></svg>`)
  }

  return sharp(Buffer.from(svg))
    .composite([{ input: avatarLayer, left: AVATAR_X, top: avatarTop }])
    .webp({ quality: 92 })
    .toBuffer()
}

let handler = async (m, { conn, args, usedPrefix, command }) => {
  const text = args.join(' ').trim() || (m.quoted?.text || '').trim()

  if (!text) {
    return conn.reply(
      m.chat,
      `⚪ Escribe el texto del sticker.\n\nEjemplo: ${usedPrefix + command} hola`,
      m,
      global.rcanal
    )
  }

  const who = m.mentionedJid?.[0] || (m.fromMe ? conn.user.jid : m.sender)
  const number = who.split('@')[0]
  const message = text.replace(new RegExp(`@${number}\\s*`, 'g'), '').trim()

  if (!message) {
    return conn.reply(m.chat, '⚪ Escribe un texto además de la mención.', m, global.rcanal)
  }

  if (message.length > MAX_TEXT) {
    return conn.reply(
      m.chat,
      `❌ El texto es demasiado largo. Usa máximo ${MAX_TEXT} caracteres.`,
      m,
      global.rcanal
    )
  }

  try {
    const name = (await conn.getName(who)) || number
    const avatar = await getAvatar(conn, who)
    const webp = await buildQuote(String(name), message, avatar)
    const { packname, author } = resolveStickerMeta(m, conn)
    const sticker = await addExif(webp, packname, author)

    await conn.sendFile(m.chat, sticker, 'qc.webp', '', m, null, global.rcanal)
  } catch (error) {
    console.error('[qc] Error:', error)
    return conn.reply(
      m.chat,
      `❌ No se pudo crear el sticker: ${error.message || 'error desconocido'}`,
      m,
      global.rcanal
    )
  }
}

handler.help = ['qc <texto> → crea un sticker de cita con tu foto y nombre']
handler.tags = ['stickers']
handler.command = ['qc']

export default handler
