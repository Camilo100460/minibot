import syntaxerror from 'syntax-error'

export function checkPluginSyntax(source, filename) {
  return syntaxerror(source, filename, {
    sourceType: 'module',
    ecmaVersion: 2021,
    allowAwaitOutsideFunction: true
  })
}
