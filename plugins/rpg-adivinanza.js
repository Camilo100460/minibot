import { createRiddleHandler } from '../lib/riddle-game.js'

export default createRiddleHandler({
  dataset: 'adivinanzas.json',
  activeKey: 'adivinanzasActivas',
  commandName: 'adivinanza',
  commands: ['adivinanza', 'adivinanzas', 'riddle'],
  title: '🧩 𝗔𝗗𝗜𝗩𝗜𝗡𝗔𝗡𝗭𝗔𝗦',
  categoryLabel: 'Categoría',
  durationMs: 60_000,
  cooldownMs: 3 * 60_000,
  cooldownKey: 'lastAdivinanza',
  preventOverlap: true,
  replyInstruction: true,
  helpText: '.adivinanza (responde citando la pregunta; premio de 250-500 monedas)'
})
