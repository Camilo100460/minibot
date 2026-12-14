const ownerOnlyCommands = new Set([
  'code', 'qrr',
  'bots', 'subbots', 'listbots', 'listjadibot',
  'botinfo', 'info', 'infobot',
  'setbotname', 'setbotimg', 'setautoread',
  'modosub', 'modobot', 'botactivo', 'onlybot',
  'reconnect', 'reconnectbots',
  'maxsubs', 'maxsub', 'limsubs',
  'subme', 'submessage', 'submsg'
])

export async function blockSubbotCommand(command, tags, isROwner, m) {
  const isSubbotCommand = ownerOnlyCommands.has(command) ||
    tags.includes('subbots') || tags.includes('serbot')
  if (!isSubbotCommand || isROwner) return false
  await m.reply('[❗] Este comando solo puede ser usado por los dueños del bot.')
  return true
}
