const random = max => Math.floor(Math.random() * max)
const pick = arr => arr[random(arr.length)]
const hex = (pad = 2) => random(16 ** pad).toString(16).padStart(pad, '0')

const randomIp = () => `${1 + random(223)}.${random(256)}.${random(256)}.${1 + random(254)}`
const randomIpv6 = () => Array.from({ length: 8 }, () => hex(4)).join(':')
const randomMac = () => {
  const oui = pick(['3C:52:82', 'F4:F2:6D', 'A4:5E:60', '00:1A:2B', 'D8:BB:C1'])
  return `${oui}:${hex()}:${hex()}:${hex()}`.toUpperCase()
}
const sessionId = () => Array.from({ length: 16 }, () => hex(1)).join('').toUpperCase()

const PORTS = [
  '21/ftp', '22/ssh', '53/dns', '80/http', '443/https',
  '3306/mysql', '3389/rdp', '8080/http-alt', '5900/vnc'
]
const ISPS = ['NetSim Telecom', 'FakeNet S.A.', 'Demo Broadband', 'Simulated Fiber Co.']
const ROUTERS = ['TP-Link Archer (demo)', 'Huawei HG8245 (demo)', 'MikroTik hAP (demo)', 'ZTE F670 (demo)']
const OS = ['Windows 11 (sim)', 'Android 14 (sim)', 'Ubuntu 22.04 (sim)', 'iOS 17 (sim)']

let handler = async (m, { text }) => {
  const name = String(text || '').trim() || 'Usuario desconocido'
  const ports = Array.from(new Set(Array.from({ length: 3 }, () => pick(PORTS)))).join(', ')

  const message = `🕵️ *DOXEO COMPLETADO* 🕵️

👤 *Objetivo:* ${name}
🆔 *Sesión:* ${sessionId()}
⏱️ *Tiempo:* ${(2 + Math.random() * 3).toFixed(2)}s
🌐 *IP:* ${randomIp()}
🔐 *IPv6:* ${randomIpv6()}
💻 *MAC:* ${randomMac()}
📡 *ISP:* ${pick(ISPS)}
🔎 *DNS:* ${randomIp()}
🚪 *Gateway:* 192.168.${random(256)}.1
📶 *Latencia:* ${10 + random(90)} ms | *TTL:* ${pick([64, 117, 128])}
📦 *Puertos abiertos:* ${ports}
📟 *Router:* ${pick(ROUTERS)}
🖥️ *Sistema:* ${pick(OS)}
`

  return m.reply(message)
}

handler.help = ['doxeo <nombre>']
handler.tags = ['fun']
handler.command = ['doxeo', 'doxear', 'doxxeo', 'doxeame']

export default handler