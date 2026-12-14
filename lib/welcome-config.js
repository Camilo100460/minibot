import crypto from 'node:crypto'
import path from 'node:path'

export const WELCOME_MEDIA_DIR = path.join(process.cwd(), 'storage', 'welcome-media')

export const DEFAULT_WELCOME = `> 🐬 ¡Welcome to @group! 🐬
◦ Usuario: @user 🎀
◦ Date: \${date}

> 🌟 ¡Qué emoción! @user 🫶 se ha sumado a nuestro grupo. ¡Bienvenida!`

export const DEFAULT_GOODBYE = `> 🐬 ¡Hasta pronto, @group! 🐬
◦ Usuario: @user 🎀
◦ Date: \${date}

> 💫 @user ha salido de nuestro grupo. ¡Gracias por compartir este tiempo con nosotros!`

const STRING_FIELDS = [
  'welcomeMsg', 'goodbyeMsg',
  'welcomeImg', 'goodbyeImg', 'welcomeImgUrl', 'goodbyeImgUrl',
  'welcomeAudio', 'goodbyeAudio', 'welcomeAudioMime', 'goodbyeAudioMime'
]

export function getWelcomeConfig(chatId) {
  global.db.data.bienvenidas ||= {}
  const current = global.db.data.bienvenidas[chatId]
  if (!current || typeof current !== 'object') {
    global.db.data.bienvenidas[chatId] = { formatVersion: 3, enabled: current === true, welcomeEnabled: current === true, goodbyeEnabled: current === true }
  }

  const config = global.db.data.bienvenidas[chatId]
  if (config.formatVersion !== 2 && config.formatVersion !== 3) {
    config.welcomeEnabled = config.enabled === true
    config.goodbyeEnabled = config.enabled === true
    config.welcomeMsg = ''
    config.goodbyeMsg = ''
  }
  config.formatVersion = 3

  if (typeof config.welcomeEnabled !== 'boolean') config.welcomeEnabled = config.enabled === true
  if (typeof config.goodbyeEnabled !== 'boolean') config.goodbyeEnabled = config.enabled === true
  for (const field of ['audwelEnabled', 'audbyeEnabled', 'welcomeAudioPtt', 'goodbyeAudioPtt']) {
    if (typeof config[field] !== 'boolean') config[field] = false
  }
  for (const field of STRING_FIELDS) {
    if (typeof config[field] !== 'string') config[field] = ''
  }
  for (const field of ['welcomeMediaType', 'goodbyeMediaType']) {
    if (!['image', 'video', 'gif'].includes(config[field])) config[field] = 'image'
  }
  config.enabled = config.welcomeEnabled || config.goodbyeEnabled
  return config
}

export function getStoredMediaPath(chatId, name, extension) {
  const key = crypto.createHash('sha256').update(`${chatId}:${name}`).digest('hex')
  return path.join(WELCOME_MEDIA_DIR, `${key}.${extension}`)
}
