import { shouldSkipByModoSub } from '../plugins/modo-sub.js'
import { findGroupParticipant, findBotParticipant, participantJids, senderJidCandidates, jidsOverlap } from './group-participant.js'

const recent = new Map()

export function getAntiDemote(chatId) {
  global.db.data.antiDemote ||= {}
  const current = global.db.data.antiDemote[chatId]
  if (!current || typeof current !== 'object') global.db.data.antiDemote[chatId] = { enabled: false, by: [] }
  const config = global.db.data.antiDemote[chatId]
  if (!Array.isArray(config.by)) config.by = []
  return config
}

function ownerJids() {
  const owners = (global.owner || []).map(([number]) => `${String(number).replace(/\D/g, '')}@s.whatsapp.net`)
  const lids = (global.ownerLid || []).map(([number]) => `${String(number).replace(/\D/g, '')}@lid`)
  return [...owners, ...lids]
}

// El activador y los dueños del bot pueden quitar admins sin castigo
export function isAntiDemoteExempt(conn, config, actorJids) {
  if (jidsOverlap(config.by, actorJids)) return true
  if (jidsOverlap(ownerJids(), actorJids)) return true
  return jidsOverlap([conn.user?.jid, conn.user?.lid].filter(Boolean), actorJids)
}

export async function punishDemoter(conn, chatId, actorJids, targetJid) {
  const metadata = await conn.groupMetadata(chatId).catch(() => null)
  const participants = metadata?.participants || []
  const actor = findGroupParticipant(participants, actorJids[0], conn)
  if (!actor || !actor.admin) return false
  const actorId = actor.id || actorJids[0]

  try {
    await conn.groupParticipantsUpdate(chatId, [actorId], 'demote')
  } catch (error) {
    console.error('[antidemote] No se pudo quitar el admin:', error?.message || error)
    return false
  }

  const mentions = [actorId, targetJid].filter(Boolean)
  await conn.sendMessage(chatId, {
    text: `🚫 *Anti-degradar activo*\n\n@${actorId.split('@')[0]} intentó quitar el admin${targetJid ? ` a @${targetJid.split('@')[0]}` : ''} y perdió su rol de administrador.`,
    mentions
  }).catch(() => {})
  return true
}

export async function handleAntiDemote(conn, update) {
  const { id, participants, action, author, authorPn } = update
  if (action !== 'demote' || !id || !author) return
  if (!id.endsWith('@g.us') || !global.db?.data) return

  const config = getAntiDemote(id)
  if (!config.enabled) return
  if (shouldSkipByModoSub(conn, id)) return

  const actorJids = senderJidCandidates(null, conn, [author, authorPn])
  if (isAntiDemoteExempt(conn, config, actorJids)) return

  const target = typeof participants?.[0] === 'string' ? participants[0] : participants?.[0]?.id
  const key = `${id}:${actorJids.join(',')}:${target}`
  const now = Date.now()
  for (const [k, t] of recent) if (now - t > 15000) recent.delete(k)
  if (recent.has(key)) return
  recent.set(key, now)

  const metadata = await conn.groupMetadata(id).catch(() => null)
  const bot = findBotParticipant(metadata?.participants || [], conn)
  if (!bot?.admin) return

  await punishDemoter(conn, id, actorJids, target)
}
