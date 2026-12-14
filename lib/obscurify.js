const ENDPOINT = 'https://obscurify.ai/anon/chat/completions'
const MODEL = 'deepseek/deepseek-v4-flash'
const MAX_HISTORY = 10
const histories = new Map()
const queues = new Map()

async function sendMessage(chatKey, instructions, prompt) {
  const history = histories.get(chatKey) || []
  const context = history.map(message =>
    `${message.role === 'assistant' ? 'Asistente' : 'Usuario'}: ${message.content}`
  ).join('\n')
  const fullPrompt = [
    instructions,
    context ? `Conversación anterior:\n${context}` : '',
    `Usuario: ${prompt}`
  ].filter(Boolean).join('\n\n')

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'obscurify-client-js/1.0' },
    body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: fullPrompt }], stream: false }),
    signal: AbortSignal.timeout(60_000)
  })
  if (response.status === 429) throw new Error('Obscurify: límite de invitados alcanzado')
  if (!response.ok) throw new Error(`Obscurify: HTTP ${response.status}`)

  const data = await response.json()
  let content = data?.choices?.[0]?.message?.content
  if (Array.isArray(content)) content = content.map(part => typeof part?.text === 'string' ? part.text : '').join('')
  if (typeof content !== 'string' || !content.trim()) throw new Error('Obscurify: respuesta vacía')
  content = content.trim()
  histories.set(chatKey, [...history, { role: 'user', content: prompt }, { role: 'assistant', content }].slice(-MAX_HISTORY))
  return content
}

export async function askObscurify(chatKey, instructions, prompt) {
  if (!chatKey || typeof instructions !== 'string' || typeof prompt !== 'string' || !prompt.trim()) {
    throw new Error('Falta el chat o la pregunta para Obscurify')
  }
  const prior = queues.get(chatKey) || Promise.resolve()
  const current = prior.catch(() => {}).then(() => sendMessage(chatKey, instructions, prompt))
  queues.set(chatKey, current)
  try {
    return await current
  } finally {
    if (queues.get(chatKey) === current) queues.delete(chatKey)
  }
}
