import { downloadTikTok, searchTikTok } from './tiktok-2.js'

const TT_URL_RE =
  /(?:https?:\/\/)?(?:www\.|vm\.|vt\.|m\.|t\.)?tiktok\.com\/[^\s]+/i

async function sendVideo(conn, m, video) {
  if (video.type === 'image' && Array.isArray(video.images) && video.images.length) {
    for (const img of video.images.slice(0, 6)) {
      await conn.sendMessage(
        m.chat,
        { image: { url: img }, contextInfo: { ...rcanal.contextInfo } },
        { quoted: m }
      )
    }
    return
  }

  if (!video.play) throw new Error('Sin URL de video')

  await conn.sendMessage(
    m.chat,
    {
      video: { url: video.play },
      contextInfo: { ...rcanal.contextInfo }
    },
    { quoted: m }
  )
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text?.trim()) {
    return conn.sendMessage(
      m.chat,
      {
        text:
          `*[❗] Ingresa un término o un enlace de TikTok.*
` +
          `Ejemplo:
> ${usedPrefix + command} funk
> ${usedPrefix + command} https://www.tiktok.com/...`,
        contextInfo: { ...rcanal.contextInfo }
      },
      { quoted: m }
    )
  }

  const input = text.trim()
  const isUrl = TT_URL_RE.test(input)

  try {
    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } }).catch(() => {})

    if (isUrl) {
      const link = input.match(TT_URL_RE)?.[0] || input
      const video = await downloadTikTok(link)
      await sendVideo(conn, m, video)
    } else {
      const results = await searchTikTok(input, 1)
      const video = results[0]
      if (!video) {
        return conn.sendMessage(
          m.chat,
          {
            text: '*[❗] No se encontraron resultados para tu búsqueda.*',
            contextInfo: { ...rcanal.contextInfo }
          },
          { quoted: m }
        )
      }
      await sendVideo(conn, m, video)
    }

    await conn.sendMessage(m.chat, { react: { text: '✓', key: m.key } }).catch(() => {})
  } catch (e) {
    console.error('Error en tiktok-search:', e)
    await conn.sendMessage(m.chat, { react: { text: '✗', key: m.key } }).catch(() => {})
    conn.sendMessage(
      m.chat,
      {
        text: `*[❗] Ocurrió un error al procesar TikTok.*
> ${e?.message || e}`,
        contextInfo: { ...rcanal.contextInfo }
      },
      { quoted: m }
    )
  }
}

handler.help = ['#tiktok <búsqueda | link>']
handler.tags = ['busqueda', 'descargas']
handler.command = ['tiktok', 'ttsearch', 'tt']

export default handler
