import { getWelcomeConfig } from '../lib/welcome-config.js'
import { getAntiDemote } from '../lib/anti-demote.js'

const flag = value => (value ? 'Activo ✅' : 'Inactivo ❌')

let handler = async (m, { conn, usedPrefix }) => {
  if (!m.isGroup) return m.reply('Este menú solo funciona dentro de un grupo.')

  const config = getWelcomeConfig(m.chat)
  const text = [
    '╭━━〔 ✨ *MENÚ DEL GRUPO* 〕━━╮',
    '┃ *Bienvenidas y despedidas*',
    '┣━━━━━━━━━━',
    `┃ 👋 Bienvenida: ${flag(config.welcomeEnabled)}`,
    `┃ 🚪 Despedida: ${flag(config.goodbyeEnabled)}`,
    `┃ 🔊 Audio bienvenida: ${flag(config.audwelEnabled)}`,
    `┃ 🔊 Audio despedida: ${flag(config.audbyeEnabled)}`,
    `┃ 🛡️ Anti-degradar: ${flag(getAntiDemote(m.chat).enabled)}`,
    '┣━━━━━━━━━━',
    '┃ *Activar / desactivar*',
    `┃ ${usedPrefix}enable welcome | ${usedPrefix}disable welcome`,
    `┃ ${usedPrefix}enable bye | ${usedPrefix}disable bye`,
    `┃ ${usedPrefix}enable audwel | ${usedPrefix}disable audwel`,
    `┃ ${usedPrefix}enable audbye | ${usedPrefix}disable audbye`,
    `┃ ${usedPrefix}enable antidemote | ${usedPrefix}disable antidemote`,
    '┣━━━━━━━━━━',
    '┃ *Personalizar*',
    `┃ ${usedPrefix}setwelcome <texto>`,
    `┃ ${usedPrefix}setbye <texto>`,
    '┃ (o responde a una imagen, GIF o video)',
    `┃ ${usedPrefix}setaudwel (responde a un audio)`,
    `┃ ${usedPrefix}setaudbye (responde a un audio)`,
    '┣━━━━━━━━━━',
    '┃ *Variables*',
    '┃ @user: menciona al usuario',
    '┃ @group: nombre del grupo',
    '┃ @desc: descripción del grupo',
    '╰━━━━━━━━━━'
  ].join('\n')

  return conn.sendMessage(m.chat, { text }, { quoted: m })
}

handler.help = ['menubienvenida', 'menubienvenidas']
handler.tags = ['grupo']
handler.command = ['menubienvenida', 'menubienvenidas']
handler.group = true

export default handler
