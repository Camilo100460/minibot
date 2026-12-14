let handler = async (m, { conn, participants }) => {
  if (!m.isGroup) return

  try {
    // 1. Filtrar al bot de la lista de participantes
    const botJid = conn.user?.jid || conn.user?.id
    const members = (participants || []).filter(p => p.id !== botJid)

    if (members.length < 10) {
      return conn.sendMessage(m.chat, { 
        text: '[❗] Se necesitan al menos 10 miembros en el grupo para formar las 5 parejas.' 
      }, { quoted: m })
    }

    // 2. Mezclar aleatoriamente y seleccionar exactamente 5 parejas (10 personas)
    const shuffled = [...members].sort(() => 0.5 - Math.random())
    const pairs = []

    for (let i = 0; i < 5; i++) {
      pairs.push({
        user1: shuffled[i * 2],
        user2: shuffled[i * 2 + 1]
      })
    }

    // 3. Banco amplio de frases divertidas, de infieles, cachones y tóxicos
    const bancoFrases = [
      { frase: "𝘌𝘴𝘵á𝘯 𝘫𝘶𝘯𝘵𝘰𝘴 𝘱𝘦𝘳𝘰 𝘴𝘦 𝘦𝘯𝘨𝘢ñ𝘢𝘯 𝘤𝘰𝘯 𝘦𝘭 𝙫𝙚𝙘𝙞𝙣𝙤", emoji: "🤫" },
      { frase: "𝘊𝘢𝘤𝘩𝘰𝘯𝘦𝘴 𝘱𝘦𝘳𝘰 𝘧𝘦𝘭𝘪𝘤𝘦𝘴 𝙭𝘿", emoji: "🤘" },
      { frase: "𝘌𝘭 𝙆𝙐𝙀𝙍𝙍𝙊 𝘰 𝘭𝘢 𝙆𝙐𝙀𝙍𝙍𝘼 𝘰𝘧𝘪𝘤𝘪𝘢𝘭 𝘥𝘦𝘭 𝘨𝘳𝘶𝘱𝘰", emoji: "🔥" },
      { frase: "𝘚𝘦 𝘤𝘢𝘴𝘢𝘳𝘰𝘯 𝘦𝘯 𝘴𝘦𝘤𝘳𝘦𝘵𝘰 𝘱𝘢𝘳𝘢 𝘲𝘶𝘦 𝘦𝘭 𝘦𝘹 𝘯𝘰 𝘴𝘦 𝘦𝘯𝘵𝘦𝘳𝘦", emoji: "💍" },
      { frase: "𝘛𝘪𝘦𝘯𝘦𝘯 𝘮á𝘴 𝘤𝘶𝘦𝘳𝘯𝘰𝘴 𝘲𝘶𝘦 𝘶𝘯 𝘷𝘦𝘯𝘢𝘥𝘰 𝘦𝘯 𝘥𝘪𝘤𝘪𝘦𝘮𝘣𝘳𝘦", emoji: "🦌" },
      { frase: "𝘑𝘶𝘨𝘢𝘯𝘥𝘰 𝘥𝘰𝘣𝘭𝘦 𝘣𝘢𝘯𝘥𝘢 𝘱𝘦𝘳𝘰 𝘴𝘦 𝘲𝘶𝘪𝘦𝘳𝘦𝘯", emoji: "🎭" },
      { frase: "𝘌𝘴𝘵𝘰 𝘷𝘢 𝘢 𝘵𝘦𝘳𝘮𝘪𝘯𝘢𝘳 𝘦𝘯 𝘱𝘦𝘭𝘦𝘢 𝘥𝘦 𝘤𝘦𝘭𝘰𝘴", emoji: "⚡" },
      { frase: "𝘗𝘰𝘳 𝘥í𝘢 𝘯𝘰𝘷𝘪𝘰𝘴, 𝘱𝘰𝘳 𝘭𝘢 𝘯𝘰𝘤𝘩𝘦 𝘥𝘦𝘴𝘤𝘰𝘯𝘰𝘤𝘪𝘥𝘰𝘴", emoji: "🌙" },
      { frase: "𝘓𝘰𝘴 𝘮á𝘴 𝘵ó𝘹𝘪𝘤𝘰𝘴 𝘱𝘦𝘳𝘰 𝘪𝘯𝘴𝘦𝘱𝘢𝘳𝘢𝘣𝘭𝘦𝘴", emoji: "☣️" },
      { frase: "𝘈 𝘦𝘴𝘵𝘦 𝘱𝘢𝘴𝘰 𝘩𝘢𝘺 𝘦𝘮𝘣𝘢𝘳𝘢𝘻𝘰 𝘴𝘰𝘳𝘱𝘳𝘦𝘴𝘢", emoji: "🍼" },
      { frase: "𝘗𝘢𝘳𝘦𝘫𝘢 𝘥𝘦 𝘰𝘤𝘢𝘴𝘪ó𝘯, 𝘯𝘪 𝘦𝘭𝘭𝘰𝘴 𝘴𝘢𝘣𝘦𝘯 𝘲𝘶é 𝘱𝘢𝘴𝘢", emoji: "👀" },
      { frase: "𝘓𝘦𝘴 𝘷𝘪 𝘮𝘦𝘯𝘴𝘢𝘫𝘦𝘴 𝘰𝘤𝘶𝘭𝘵𝘰𝘴 𝘦𝘯 𝘦𝘭 𝘤𝘦𝘭𝘶𝘭𝘢𝘳", emoji: "📱" },
      { frase: "𝘍𝘪𝘦𝘭𝘦𝘴... 𝘩𝘢𝘴𝘵𝘢 𝘲𝘶𝘦 𝘭𝘭𝘦𝘨𝘶𝘦 𝘰𝘵𝘳𝘰", emoji: "📉" },
      { frase: "𝘌𝘴𝘵ó𝘯 𝘮á𝘴 𝘢𝘮𝘢𝘳𝘳𝘢𝘥𝘰𝘴 𝘲𝘶𝘦 𝘤𝘰𝘯 𝐛𝐫𝐮𝐣𝐞𝐫í𝐚", emoji: "🔮" }
    ]

    // Mezclar las frases para que salgan aleatorias en cada uso
    const frasesAleatorias = [...bancoFrases].sort(() => 0.5 - Math.random())

    // 4. Construir el texto final
    let txt = `💖*< LAS 5 MEJORES PAREJAS />* 💖\n\n`

    pairs.forEach((pair, index) => {
      const position = index + 1
      const item = frasesAleatorias[index]

      txt += `${position}. @${pair.user1.id.split('@')[0]} ${item.emoji} @${pair.user2.id.split('@')[0]}\n`
      txt += ` ${item.frase}\n\n`
    })

    const mentions = pairs.flatMap(p => [p.user1.id, p.user2.id])

    // 5. Enviar el mensaje
    return await conn.sendMessage(m.chat, {
      text: txt.trim(),
      mentions: mentions
    }, { quoted: m })

  } catch (e) {
    console.error('Error en topparejas:', e)
    return conn.sendMessage(m.chat, { 
      text: '[❌] Ocurrió un error al generar las parejas.' 
    }, { quoted: m })
  }
}

handler.help = ['topparejas']
handler.tags = ['fun', 'group']
handler.command = ['topparejas', 'toppareja', 'parejas', 'parejatop']
handler.group = true

export default handler