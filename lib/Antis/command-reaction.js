/**
 * Reacciona al mensaje cuando el comando escrito no existe.
 */

const UNKNOWN_COMMAND_REACTION = '❓'

export async function handleCommandSuggestions(m, conn, commandExecuted, isAdmin = false, isOwner = false) {
  if (!m.text || commandExecuted || m.commandExecuted) return false
  if (!m.isGroup) return false

  if (global.db.data.soloAdmin && global.db.data.soloAdmin[m.chat] === true) {
    if (!isAdmin && !isOwner) return false
  }

  if (global.db.data.botGroups && global.db.data.botGroups[m.chat] === false) {
    return false
  }

  const str2Regex = str => str.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&')
  const _prefix = conn.prefix ? conn.prefix : global.prefix
  const match = (_prefix instanceof RegExp ?
    [[_prefix.exec(m.text), _prefix]] :
    Array.isArray(_prefix) ?
      _prefix.map(p => {
        const re = p instanceof RegExp ? p : new RegExp(str2Regex(p))
        return [re.exec(m.text), re]
      }) :
      typeof _prefix === 'string' ?
        [[new RegExp(str2Regex(_prefix)).exec(m.text), new RegExp(str2Regex(_prefix))]] :
        [[[], new RegExp]]
  ).find(p => p[1] && p[0])

  if (!match) return false

  const noPrefix = m.text.slice(match[0][0].length).trim()
  const [commandText] = noPrefix.split(/\s+/)
  if (!commandText) return false

  return conn.sendMessage(m.chat, {
    react: { text: UNKNOWN_COMMAND_REACTION, key: m.key }
  }).catch(() => false)
}
