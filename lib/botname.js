// Nombre del bot en texto normal (las letras Unicode "negritas" de config.js se convierten a ASCII)
export function getBotName() {
  const name = String(global.namebot || global.packname || 'MINI BOT').normalize('NFKD').trim()
  return name || 'MINI BOT'
}
