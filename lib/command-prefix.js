export function allowsNoPrefix(isGroup, chat, antiprefijo) {
  return Boolean(isGroup && antiprefijo?.[chat] === true)
}
