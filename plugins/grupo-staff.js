import { participantJids } from '../lib/group-participant.js'

const handler = async (m, { conn, text }) => {
  if (!m.isGroup) return m.reply('[❗] Este comando solo funciona en grupos.')

  try {
    const metadata = await conn.groupMetadata(m.chat)
    if (!Array.isArray(metadata?.participants)) throw new Error('Lista de participantes no disponible')

    const admins = metadata.participants.filter(p => p.admin === 'admin' || p.admin === 'superadmin')
    if (!admins.length) return m.reply('[❗] No encontré administradores en el grupo.')

    const mentions = admins.map(admin => participantJids(admin, conn)[0])
    if (mentions.some(jid => !jid)) throw new Error('No se pudo identificar a un administrador')
    const uniqueMentions = [...new Set(mentions)]
    const message = String(text || '').trim()
    const lines = uniqueMentions.map(jid => `• @${jid.split('@')[0]}`)

    return await conn.sendMessage(m.chat, {
      text: `📣 *ADMINISTRADORES DEL GRUPO*\n${message ? `\n${message}\n` : ''}\n${lines.join('\n')}`,
      mentions: uniqueMentions
    }, { quoted: m })
  } catch (error) {
    console.error('[staff] Error al mencionar administradores:', error)
    return m.reply('[❌] No pude mencionar a los administradores del grupo.')
  }
}

handler.help = ['staff [mensaje]']
handler.tags = ['grupo']
handler.command = ['staff']
handler.group = true

export default handler
