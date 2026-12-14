import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import sharp from './sharp.js'
import { participantJids } from './group-participant.js'

export const SIZE = 256
export const CARD_WIDTH = 900
export const CARD_HEIGHT = 600
export const DEFAULT_AVATAR = fileURLToPath(new URL('../imagenlove.jpg', import.meta.url))

export function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function isPhoneLikeName(value) {
  return /^[+\d\s().-]+$/.test(String(value || '').trim())
}

export async function getDisplayName(conn, jid, message) {
  const decodedJid = conn.decodeJid(jid) || jid
  if (decodedJid === conn.decodeJid(message.sender) && message.pushName?.trim()) {
    return message.pushName.trim()
  }

  const cachedNames = participantJids({ id: decodedJid }, conn)
    .map(candidate => conn.chats?.[candidate])
    .filter(Boolean)
    .map(contact => contact.notify || contact.name || contact.vname || contact.verifiedName)
    .map(name => String(name || '').trim())
    .find(name => name && !isPhoneLikeName(name))
  if (cachedNames) return cachedNames

  if (message.isGroup) {
    try {
      const metadata = conn.chats?.[message.chat]?.metadata || await conn.groupMetadata(message.chat)
      const participant = metadata.participants?.find(item => participantJids(item, conn).includes(decodedJid))
      const name = String(participant?.notify || participant?.name || participant?.verifiedName || '').trim()
      if (name && !isPhoneLikeName(name)) return name
    } catch {}
  }

  try {
    const name = String(await Promise.resolve(conn.getName(decodedJid)) || '').trim()
    if (name && !isPhoneLikeName(name)) return name
  } catch {}

  return 'Usuario'
}

function makeFallbackAvatar(jid) {
  const hue = createHash('sha1').update(jid).digest()[0] * 360 / 255
  const initials = escapeXml(jid.split('@')[0].slice(-2) || '♡')
  return Buffer.from(`<svg width="${SIZE}" height="${SIZE}" xmlns="http://www.w3.org/2000/svg"><rect width="${SIZE}" height="${SIZE}" fill="hsl(${hue},55%,35%)"/><circle cx="128" cy="128" r="94" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="3"/><text x="128" y="151" text-anchor="middle" font-family="Arial,sans-serif" font-size="68" font-weight="700" fill="#ffffff">${initials}</text></svg>`)
}

const AVATAR_TTL = 10 * 60 * 1000
const AVATAR_TIMEOUT = 4000
const avatarCache = new Map()
let defaultAvatarPromise = null

export function withTimeout(promise, ms) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms) })
  ]).finally(() => clearTimeout(timer))
}

function getDefaultAvatar(fallbackImage, jid) {
  if (fallbackImage !== DEFAULT_AVATAR) {
    return sharp(fallbackImage).rotate().resize(SIZE, SIZE, { fit: 'cover' }).png().toBuffer()
      .catch(() => sharp(makeFallbackAvatar(jid)).png().toBuffer())
  }
  defaultAvatarPromise ||= sharp(DEFAULT_AVATAR).rotate().resize(SIZE, SIZE, { fit: 'cover' }).png().toBuffer()
    .catch(() => { defaultAvatarPromise = null; return sharp(makeFallbackAvatar(jid)).png().toBuffer() })
  return defaultAvatarPromise
}

async function downloadAvatar(conn, jid) {
  const url = await conn.profilePictureUrl(jid, 'image')
  const response = await fetch(url, { signal: AbortSignal.timeout(AVATAR_TIMEOUT) })
  if (!response.ok) throw new Error(`Avatar HTTP ${response.status}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) throw new Error('Avatar vacío o demasiado grande')
  return sharp(buffer).rotate().resize(SIZE, SIZE, { fit: 'cover' }).png().toBuffer()
}

export async function getAvatar(conn, jid, fallbackImage = DEFAULT_AVATAR) {
  const cached = avatarCache.get(jid)
  if (cached && cached.expires > Date.now()) return cached.buffer || getDefaultAvatar(fallbackImage, jid)

  try {
    const buffer = await withTimeout(downloadAvatar(conn, jid), AVATAR_TIMEOUT + 500)
    avatarCache.set(jid, { buffer, expires: Date.now() + AVATAR_TTL })
    return buffer
  } catch {
    avatarCache.set(jid, { buffer: null, expires: Date.now() + AVATAR_TTL })
    return getDefaultAvatar(fallbackImage, jid)
  }
}

export async function makeRoundAvatar(buffer) {
  const mask = Buffer.from(`<svg width="${SIZE}" height="${SIZE}" xmlns="http://www.w3.org/2000/svg"><circle cx="128" cy="128" r="128" fill="#fff"/></svg>`)
  return sharp(buffer)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer()
}

export function makeCardSvg({ score, title, subtitle = 'RESULTADO DE SU COMBINACIÓN', message, firstName, secondName, includeBackground = true }) {
  const barWidth = Math.round(440 * score / 100)
  const messageLines = wrapText(message, 56)
  const messageY = messageLines.length > 2 ? 512 : messageLines.length > 1 ? 521 : 530
  const fitName = name => {
    const value = String(name || 'Usuario').trim()
    return escapeXml(value.length > 20 ? `${value.slice(0, 19)}…` : value)
  }
  return Buffer.from(`<svg width="${CARD_WIDTH}" height="${CARD_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#171923"/><stop offset="1" stop-color="#35202e"/></linearGradient>
      <linearGradient id="accent"><stop stop-color="#ff6485"/><stop offset="1" stop-color="#ffb36b"/></linearGradient>
      <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#09090d" flood-opacity=".48"/></filter>
    </defs>
    <rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" rx="38" fill="${includeBackground ? 'url(#bg)' : 'transparent'}"/>
    <rect x="20" y="20" width="860" height="560" rx="30" fill="#211728" opacity="${includeBackground ? '.0' : '.32'}" stroke="#ffe9ec" stroke-opacity=".3" stroke-width="2"/>
    <text x="450" y="68" text-anchor="middle" fill="#ffe9ec" font-family="Arial,sans-serif" font-size="28" font-weight="700">${escapeXml(title)}</text>
    <text x="450" y="103" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="16" font-weight="600">${escapeXml(subtitle)}</text>
    <text x="252" y="146" text-anchor="middle" fill="#ffffff" stroke="#513746" stroke-width="3" paint-order="stroke" font-family="Arial,sans-serif" font-size="22" font-weight="700">${fitName(firstName)}</text>
    <text x="648" y="146" text-anchor="middle" fill="#ffffff" stroke="#513746" stroke-width="3" paint-order="stroke" font-family="Arial,sans-serif" font-size="22" font-weight="700">${fitName(secondName)}</text>
    <circle cx="252" cy="302" r="137" fill="#ff6485" opacity=".82" filter="url(#shadow)"/>
    <circle cx="648" cy="302" r="137" fill="#ffb36b" opacity=".88" filter="url(#shadow)"/>
    <path d="M450 249c-18-26-58-15-58 19 0 34 58 70 58 70s58-36 58-70c0-34-40-45-58-19z" fill="url(#accent)" stroke="#fff0e8" stroke-width="4" filter="url(#shadow)"/>
    <text x="450" y="431" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="86" font-weight="800">${score}%</text>
    <rect x="230" y="466" width="440" height="14" rx="7" fill="#ffffff" opacity=".16"/>
    <rect x="230" y="466" width="${barWidth}" height="14" rx="7" fill="url(#accent)"/>
    ${messageLines.map((line, i) => `<text x="450" y="${messageY + i * 26}" text-anchor="middle" fill="#ffffff" stroke="#513746" stroke-width="2" paint-order="stroke" font-family="Arial,sans-serif" font-size="22" font-weight="700">${escapeXml(line)}</text>`).join('\n    ')}
  </svg>`)
}

export function wrapText(text, maxChars) {
  const lines = []
  let line = ''
  for (const word of String(text).split(/\s+/)) {
    if (line && `${line} ${word}`.length > maxChars) { lines.push(line); line = word } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines
}
