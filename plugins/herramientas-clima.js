import axios from 'axios'

const API_KEY = process.env.OPENWEATHER_API_KEY || global.openWeatherApiKey || '060a6bcfa19809c2cd4d97a212b19273'

const handler = async (m, { args, usedPrefix = '.', command = 'clima' }) => {
  const query = args.join(' ').trim()
  if (!query) {
    return m.reply(`🌦️ Escribe una ciudad o país.\n\nEjemplo: *${usedPrefix}${command} Bogotá*`)
  }

  try {
    const { data } = await axios.get('https://api.openweathermap.org/data/2.5/weather', {
      params: { q: query, units: 'metric', lang: 'es', appid: API_KEY },
      timeout: 10000
    })

    const windKmh = (data.wind.speed * 3.6).toFixed(1)
    const text = [
      `🌍 *Ciudad:* ${data.name}`,
      `🏳️ *País:* ${data.sys.country}`,
      `⛅ *Clima:* ${data.weather[0].description}`,
      `🌡️ *Temperatura:* ${data.main.temp}°C`,
      `🔽 *Mínima:* ${data.main.temp_min}°C`,
      `🔼 *Máxima:* ${data.main.temp_max}°C`,
      `💧 *Humedad:* ${data.main.humidity}%`,
      `💨 *Viento:* ${windKmh} km/h`
    ].join('\n')

    return m.reply(text)
  } catch (error) {
    if (error.response?.status === 404) return m.reply('❌ No encontré esa ciudad o país. Revisa que esté bien escrito.')
    console.error('Error en clima:', error.message)
    return m.reply('❌ No pude obtener el clima en este momento. Inténtalo de nuevo más tarde.')
  }
}

handler.help = ['clima <ciudad/país>']
handler.tags = ['tools']
handler.command = ['clima', 'tiempo']

export default handler
