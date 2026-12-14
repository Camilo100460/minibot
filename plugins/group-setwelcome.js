import fs from 'node:fs/promises'
import { findGroupParticipant } from '../lib/group-participant.js'
import { getWelcomeConfig, getStoredMediaPath, WELCOME_MEDIA_DIR } from '../lib/welcome-config.js'

const MAX_BYTES = 16 * 1024 * 1024

const KINDS = {
  setwelcome: { prefix: 'welcome', label: 'bienvenida', enable: 'welcome', media: true },
  setbye: { prefix: 'goodbye', label: 'despedida', enable: 'bye', media: true },
  setaudwel: { prefix: 'welcome', label: 'audio de bienvenida', enable: 'audwel', media: false },
  setaudbye: { prefix: 'goodbye', label: 'audio de despedida', enable: 'audbye', media: false }
}

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/ogg; codecs=opus': 'ogg', 'audio/wav': 'wav' }

function findMedia(m, kind) {
  for (const target of [m, m.quoted].filter(Boolean)) {
    const message = target.msg || target
    const mime = String(message.mimetype || target.mimetype || '').toLowerCase()
    if (typeof target.download !== 'function') continue
    if (kind === 'audio' && mime.startsWith('audio/')) return { target, mime, message }
    if (kind === 'visual' && (mime.startsWith('image/') || mime.startsWith('video/'))) return { target, mime, message }
  }
  return null
}

async function removeFile(file) {
  if (file) await fs.unlink(file).catch(() => {})
}

let handler = async (m, { conn, text, isAdmin, isOwner, isROwner, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('[❗] Este comando solo funciona en grupos.')

  const metadata = (conn.chats?.[m.chat]?.metadata) || await conn.groupMetadata(m.chat).catch(() => null)
  const sender = findGroupParticipant(metadata?.participants || [], m, conn)
  if (!(isAdmin || isOwner || isROwner || sender?.admin)) return m.reply('[❗] Solo los administradores pueden usar este comando.')

  const kind = KINDS[command]
  const { prefix } = kind
  const config = getWelcomeConfig(m.chat)
  const enabledKey = { welcome: 'welcomeEnabled', bye: 'goodbyeEnabled', audwel: 'audwelEnabled', audbye: 'audbyeEnabled' }[kind.enable]
  const reminder = config[enabledKey] ? '' : `\n\nℹ️ Está desactivada. Actívala con ${usedPrefix}enable ${kind.enable}`

  await fs.mkdir(WELCOME_MEDIA_DIR, { recursive: true })

  if (!kind.media) {
    const found = findMedia(m, 'audio')
    if (!found) return m.reply(`*Uso:* responde a un audio con ${usedPrefix}${command}`)
    const buffer = await found.target.download()
    if (!buffer?.length || buffer.length > MAX_BYTES) return m.reply('[❗] El audio no se pudo descargar o es demasiado pesado (máx. 16 MB).')
    const mime = found.mime.split(';')[0] || 'audio/mpeg'
    const file = getStoredMediaPath(m.chat, `${prefix}-audio`, EXTENSIONS[mime] || 'mp3')
    await removeFile(config[`${prefix}Audio`])
    await fs.writeFile(file, buffer)
    config[`${prefix}Audio`] = file
    config[`${prefix}AudioMime`] = mime
    config[`${prefix}AudioPtt`] = found.message.ptt === true
    return m.reply(`✅ Audio de ${kind.label.replace('audio de ', '')} guardado.${reminder}`)
  }

  const found = findMedia(m, 'visual')
  const body = String(text || '').trim()
  if (!body && !found) {
    return m.reply(`*Uso:* ${usedPrefix}${command} <texto>\nTambién puedes responder a una imagen, GIF o video.\n\n*Variables:* @user (menciona), @group (nombre del grupo), @desc (descripción)\nEjemplo: ${usedPrefix}${command} Hola @user, bienvenido a @group`)
  }

  if (body) config[`${prefix}Msg`] = body

  if (found) {
    const buffer = await found.target.download()
    if (!buffer?.length || buffer.length > MAX_BYTES) return m.reply('[❗] El archivo no se pudo descargar o es demasiado pesado (máx. 16 MB).')
    const isVideo = found.mime.startsWith('video/')
    const isGif = isVideo && found.message.gifPlayback === true
    const mime = found.mime.split(';')[0]
    const file = getStoredMediaPath(m.chat, `${prefix}-media`, EXTENSIONS[mime] || (isVideo ? 'mp4' : 'jpg'))
    await removeFile(config[`${prefix}Img`])
    await fs.writeFile(file, buffer)
    config[`${prefix}Img`] = file
    config[`${prefix}ImgUrl`] = ''
    config[`${prefix}MediaType`] = isGif ? 'gif' : isVideo ? 'video' : 'image'
  }

  return m.reply(`✅ ${kind.label[0].toUpperCase() + kind.label.slice(1)} actualizada${found ? ' con su archivo' : ''}.${reminder}`)
}

handler.help = ['setwelcome', 'setbye', 'setaudwel', 'setaudbye']
handler.tags = ['group']
handler.command = Object.keys(KINDS)

export default handler
