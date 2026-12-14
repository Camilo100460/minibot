/**
 * Sistema de bienvenidas y despedidas
 */

import { shouldSkipByModoSub } from '../plugins/modo-sub.js'
import { resolvePhoneNumber } from './resolve-phone.js'
import { getWelcomeConfig, DEFAULT_WELCOME, DEFAULT_GOODBYE } from './welcome-config.js'
import fs from 'node:fs/promises'

const EVENT_DEDUPE_TTL = 10_000
const recentEvents = new Map()

const KINDS = {
  add: {
    prefix: 'welcome',
    enabledKey: 'welcomeEnabled',
    audioEnabledKey: 'audwelEnabled',
    defaultMessage: DEFAULT_WELCOME,
    fallbackImage: './imagenbienvenida.jpg'
  },
  remove: {
    prefix: 'goodbye',
    enabledKey: 'goodbyeEnabled',
    audioEnabledKey: 'audbyeEnabled',
    defaultMessage: DEFAULT_GOODBYE,
    fallbackImage: './imagendespedida.jpg'
  }
}

export async function handleWelcomeGoodbye(conn, update) {
  let { id, participants, action } = update

  const kind = KINDS[action]
  if (!id || !kind) return
  id = conn.decodeJid(id)
  if (id === 'status@broadcast') return

  // Solo el bot elegido con .modosub responde bienvenidas/despedidas en el grupo
  if (id.endsWith('@g.us') && shouldSkipByModoSub(conn, id)) return
  if (!global.db?.data) return

  try {
    const config = getWelcomeConfig(id)
    if (!config[kind.enabledKey]) return

    const groupMetadata = await conn.groupMetadata(id).catch(() => null)
    if (!groupMetadata) return

    for (const participant of participants || []) {
      const raw = typeof participant === 'string' ? participant : participant?.id || participant?.jid
      if (!raw) continue
      const participantId = conn.decodeJid(String(raw))
      const eventKey = JSON.stringify([id, action, participantId])
      const now = Date.now()
      for (const [key, processedAt] of recentEvents) {
        if (now - processedAt >= EVENT_DEDUPE_TTL) recentEvents.delete(key)
      }
      if (recentEvents.has(eventKey)) continue
      recentEvents.set(eventKey, now)

      try {
        await sendWelcomeOrGoodbye(conn, kind, id, participantId, groupMetadata, config)
      } catch (error) {
        recentEvents.delete(eventKey)
        console.error(`[bienvenidas] No se pudo enviar el mensaje (${kind.prefix}):`, error)
      }

      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  } catch (error) {
    console.error('[bienvenidas] Error procesando el evento del grupo:', error)
  }
}

async function sendWelcomeOrGoodbye(conn, kind, groupId, participantId, groupMetadata, config) {
  const { prefix } = kind
  const user = await conn.getName(participantId) || 'Usuario'
  const group = groupMetadata.subject || await conn.getName(groupId) || 'Grupo'
  const now = new Date()
  const date = `${now.getDate()} de ${now.toLocaleDateString('es-ES', { month: 'long' }).toLocaleUpperCase('es-ES')}`
  const time = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

  const caption = replacePlaceholders(config[`${prefix}Msg`] || kind.defaultMessage, {
    user,
    group,
    description: groupMetadata.desc || 'Sin descripción',
    memberCount: groupMetadata.participants.length,
    date,
    time,
    participant: participantId
  })

  const mentions = [participantId]
  const mediaType = config[`${prefix}MediaType`]
  const customMedia = await readFileSafe(config[`${prefix}Img`])
  const mediaUrl = config[`${prefix}ImgUrl`]

  let sent = false
  const customSource = customMedia || (mediaUrl ? { url: mediaUrl } : null)
  if (customSource) {
    try {
      await conn.sendMessage(groupId, buildMediaMessage(mediaType, customSource, caption, mentions))
      sent = true
    } catch (error) {
      if (!mediaUrl || !customMedia) throw error
      await conn.sendMessage(groupId, buildMediaMessage(mediaType, customMedia, caption, mentions))
      sent = true
    }
  }

  if (!sent) {
    const profileJid = await getParticipantProfileJid(conn, participantId, groupId, groupMetadata)
    const pp = profileJid ? await conn.profilePictureUrl(profileJid, 'image').catch(() => null) : null
    await conn.sendMessage(groupId, buildMediaMessage('image', { url: pp || kind.fallbackImage }, caption, mentions))
  }

  if (config[kind.audioEnabledKey]) {
    const audio = await readFileSafe(config[`${prefix}Audio`])
    if (audio) {
      await conn.sendMessage(groupId, {
        audio,
        mimetype: config[`${prefix}AudioMime`] || 'audio/mpeg',
        ptt: config[`${prefix}AudioPtt`] === true
      }).catch(error => console.error('[bienvenidas] No se pudo enviar el audio:', error))
    }
  }
}

function buildMediaMessage(type, source, caption, mentions) {
  const contextInfo = { mentionedJid: mentions }
  if (type === 'video' || type === 'gif') {
    return { video: source, gifPlayback: type === 'gif', caption, contextInfo }
  }
  return { image: source, caption, contextInfo }
}

async function readFileSafe(filePath) {
  if (!filePath) return null
  try {
    const data = await fs.readFile(filePath)
    return data.length ? data : null
  } catch {
    return null
  }
}

async function getParticipantProfileJid(conn, participantId, groupId, groupMetadata) {
  const phone = await resolvePhoneNumber(participantId, conn, null, null, {
    groupId,
    participants: groupMetadata?.participants || []
  })

  const profileJid = phone ? `${phone}@s.whatsapp.net` : participantId
  if (!profileJid || String(profileJid).endsWith('@g.us')) return null
  return profileJid
}

// Variables: @user, @group, @desc (y las antiguas ${user}, ${participant}, ${group}, ${description}, ${memberCount}, ${date}, ${time})
export function replacePlaceholders(message, data) {
  const mention = `@${String(data.participant).split('@')[0].split(':')[0]}`
  const replacements = {
    user: mention,
    group: data.group,
    desc: data.description,
    date: data.date,
    time: data.time,
    count: data.memberCount
  }

  return String(message)
    .replace(/\${user}/g, data.user)
    .replace(/\${participant}/g, mention)
    .replace(/\${group}/g, data.group)
    .replace(/\${description}/g, data.description)
    .replace(/\${memberCount}/g, data.memberCount)
    .replace(/\${date}/g, data.date)
    .replace(/\${time}/g, data.time)
    .replace(/@(user|group|desc|date|time|count)\b/gi, (_, key) => replacements[key.toLowerCase()])
}
