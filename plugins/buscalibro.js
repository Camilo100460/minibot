import { displayTitle, loadBooks, sendBook, sendList, supportedExtension, title } from './biblioteca.js'

function normalize(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ')
}

function candidates(question) {
  const full = normalize(question.replace(/\.(?:pdf|epub|docx|doc|txt|pptx|xlsx|zip)\b/gi, ''))
  const stripped = full
    .replace(/^(?:hola\s+)?(?:(?:me\s+)?(?:puedes|podrias)\s+(?:decir|buscar|encontrar|revisar|consultar)(?:me)?\s+)?(?:(?:si|que|cual)\s+)?(?:(?:esta|estan|hay|tienen|tienes|tenemos|existe|busco|buscar|encuentro|encontrar|quiero|dame|tendran|tendras)\s+)?(?:(?:en|dentro de)\s+(?:la\s+)?biblioteca\s+)?(?:(?:el|un|una|los|las)\s+)?(?:(?:libro|libros|archivo|documento|pdf|epub|docx|doc|txt|pptx|xlsx|zip|saga)\s+)?(?:(?:de|sobre|llamado|titulado)\s+)?/, '')
    .replace(/\s+(?:en (?:la )?biblioteca|por favor|gracias)(?:\s+por favor|\s+gracias)*$/, '')
    .trim()
  return [...new Set([full, stripped])].filter(value => value.length >= 2)
}

export function findBooks(question, books) {
  const searches = candidates(question)
  if (!searches.length) return []
  const extensionMatch = question.match(/\.(pdf|epub|docx|doc|txt|pptx|xlsx|zip)\b/i)
  const extension = extensionMatch ? `.${extensionMatch[1].toLowerCase()}` : ''
  return books.filter(book => {
    const name = normalize(title(book.filename))
    return (!extension || supportedExtension(book.filename) === extension) &&
      searches.some(search => name.includes(search))
  })
}

function currentBooks() {
  const plugin = global.plugins?.['biblioteca.js']
  return (plugin?.handler?.loadBooks || plugin?.loadBooks || loadBooks)()
}

export function createBookSearchHandler(getBooks = currentBooks) {
  return async (m, { conn, text = '', usedPrefix = '.' }) => {
    if (!text.trim() || !candidates(text).length) {
      return m.reply(`Escribe el nombre del libro o una pregunta. Ejemplo: *${usedPrefix}buscalibro ¿está Harry Potter?*`)
    }

    let books
    try {
      books = await getBooks()
    } catch (error) {
      console.error('[buscalibro] No se pudo consultar la biblioteca:', error)
      return m.reply('No pude consultar la biblioteca en este momento. Inténtalo más tarde.')
    }

    const matches = findBooks(text, books)
    if (!matches.length) {
      return m.reply(`No encontré ese título en la biblioteca. Prueba con parte del nombre o consulta *${usedPrefix}biblioteca*.`)
    }
    if (matches.length === 1) return sendBook(m, conn, matches[0])
    return sendList(m, `📚 *Encontré ${matches.length} libros*`,
      `Para recibir un archivo escribe *${usedPrefix}libro <número>*. Ejemplo: *${usedPrefix}libro ${matches[0].id}*:`,
      matches.map(book => `${book.id}. ${displayTitle(book.filename)} — ${book.category}`))
  }
}

const handler = createBookSearchHandler()
handler.help = ['buscalibro <pregunta o título>']
handler.tags = ['tools']
handler.command = ['buscalibro']

export default handler
