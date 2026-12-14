import { findGroupParticipant, senderJidCandidates } from '../lib/group-participant.js'
import { getWelcomeConfig } from '../lib/welcome-config.js'
import { getAntiDemote } from '../lib/anti-demote.js'
import { jidsOverlap } from '../lib/group-participant.js'

const OPTIONS = {
  welcome: { label: 'Bienvenida', set: (c, v) => { c.welcomeEnabled = v } },
  bye: { label: 'Despedida', set: (c, v) => { c.goodbyeEnabled = v } },
  audwel: { label: 'Audio de bienvenida', set: (c, v) => { c.audwelEnabled = v } },
  audbye: { label: 'Audio de despedida', set: (c, v) => { c.audbyeEnabled = v } },
  antidemote: { label: 'Anti-degradar' }
}
const ALIASES = { antidegradar: 'antidemote', despedida: 'bye', bienvenida: 'welcome' }

let handler = async (m, { conn, args, isAdmin, isOwner, isROwner, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('[❗] Este comando solo funciona en grupos.')

  const metadata = (conn.chats?.[m.chat]?.metadata) || await conn.groupMetadata(m.chat).catch(() => null)
  const sender = findGroupParticipant(metadata?.participants || [], m, conn)
  const canManage = Boolean(isAdmin || isOwner || isROwner || sender?.admin)
  if (!canManage) return m.reply('[❗] Solo los administradores pueden usar este comando.')

  const direct = ['antidegradar', 'antidemote'].includes(command)
  const enable = command === 'enable' || command === 'on' || (direct && /^(on|1|activar)$/i.test(args[0] || ''))
  const disable = command === 'disable' || command === 'off' || (direct && /^(off|0|desactivar)$/i.test(args[0] || ''))
  const rawOption = direct ? 'antidemote' : String(args[0] || '').toLowerCase()
  const option = ALIASES[rawOption] || rawOption
  const info = OPTIONS[option]

  if (!(enable || disable) || !info) {
    return m.reply(`*Uso:*\n${usedPrefix}enable <opción>\n${usedPrefix}disable <opción>\n\n*Opciones:* ${Object.keys(OPTIONS).join(', ')}\nEjemplo: ${usedPrefix}enable welcome`)
  }

  if (option === 'antidemote') {
    const config = getAntiDemote(m.chat)
    const actors = senderJidCandidates(m, conn)
    const isActivator = jidsOverlap(config.by, actors)
    if (enable) {
      if (config.enabled) return m.reply(`ℹ️ El anti-degradar ya está activo${isActivator ? '' : ' y solo quien lo activó puede cambiarlo'}.`)
      config.enabled = true
      config.by = actors
      return m.reply('✅ Anti-degradar activado. Si un admin le quita el admin a otro, perderá el suyo. Tú quedas exento.')
    }
    if (!config.enabled) return m.reply('ℹ️ El anti-degradar ya estaba desactivado.')
    if (!isActivator && !isOwner && !isROwner) return m.reply('[❗] Solo quien activó el anti-degradar (o un dueño del bot) puede desactivarlo.')
    config.enabled = false
    config.by = []
    return m.reply('✅ Anti-degradar desactivado.')
  }

  const config = getWelcomeConfig(m.chat)
  info.set(config, enable)
  config.enabled = config.welcomeEnabled || config.goodbyeEnabled
  return m.reply(`✅ ${info.label} ${enable ? 'activada' : 'desactivada'}.`)
}

handler.help = ['enable', 'disable']
handler.tags = ['group']
handler.command = ['enable', 'disable', 'antidegradar', 'antidemote']

export default handler
