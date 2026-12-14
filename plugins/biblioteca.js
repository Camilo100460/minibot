import { open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const libraryPath = fileURLToPath(new URL('../LIBROS/', import.meta.url))
const catalogPath = fileURLToPath(new URL('../storage/databases/biblioteca-catalogo.json', import.meta.url))
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
const messageLimit = 3500
const unclassified = 'Sin clasificar'
const mimeTypes = {
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.txt': 'text/plain',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.zip': 'application/zip'
}

export function supportedExtension(filename) {
  const extension = (path.extname(filename) || (/^\.[a-z0-9]+$/i.test(filename) ? filename : '')).toLowerCase()
  return Object.hasOwn(mimeTypes, extension) ? extension : ''
}

function normalize(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function title(filename) {
  const extension = supportedExtension(filename)
  return extension ? filename.slice(0, -extension.length) : filename
}

export function displayTitle(filename) {
  const extension = supportedExtension(filename)
  return extension === '.pdf' ? title(filename) : `${title(filename)} [${extension.slice(1).toUpperCase()}]`
}

export async function sendList(m, heading, instruction, lines) {
  let message = `${heading}\n${instruction}`
  for (const line of lines) {
    if (message.length + line.length + 1 > messageLimit) {
      await m.reply(message)
      message = `${heading} (continuación)\n${instruction}`
    }
    message += `\n${line}`
  }
  await m.reply(message)
}

export async function sendBook(m, conn, book) {
  try {
    await conn.sendMessage(m.chat, {
      document: { url: book.location },
      mimetype: mimeTypes[supportedExtension(book.filename)],
      fileName: book.filename
    }, { quoted: m })
  } catch (error) {
    console.error('[biblioteca] No se pudo enviar el libro:', error)
    return m.reply('No pude enviar el libro. Inténtalo de nuevo más tarde.')
  }
}

function validateCatalog(catalog) {
  if (!catalog || catalog.version !== 1 || !Array.isArray(catalog.books)) throw new Error('Formato de catálogo inválido')
  const ids = new Set()
  const filenames = new Set()
  for (const book of catalog.books) {
    if (!book || !Number.isSafeInteger(book.id) || book.id < 1 ||
        typeof book.filename !== 'string' || path.basename(book.filename) !== book.filename ||
        !supportedExtension(book.filename) || typeof book.category !== 'string' || !book.category.trim() ||
        ids.has(book.id) || filenames.has(book.filename)) {
      throw new Error('El catálogo contiene registros inválidos o duplicados')
    }
    ids.add(book.id)
    filenames.add(book.filename)
  }
}

async function acquireLock(lockPath) {
  const deadline = Date.now() + 5000
  while (true) {
    try {
      return await open(lockPath, 'wx')
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      if (Date.now() >= deadline) throw new Error(`El catálogo está bloqueado: ${lockPath}`)
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
}

async function fileHash(location) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(location)) hash.update(chunk)
  return hash.digest('hex')
}

export async function loadBooks(directory = libraryPath, indexPath = catalogPath) {
  const lockPath = `${indexPath}.lock`
  const lock = await acquireLock(lockPath)
  try {
    const catalog = JSON.parse(await readFile(indexPath, 'utf8'))
    validateCatalog(catalog)
    const entries = await readdir(directory, { withFileTypes: true })
    const files = []
    for (const entry of entries) {
      if (entry.isFile() && supportedExtension(entry.name)) {
        files.push({ filename: entry.name, category: unclassified, location: path.join(directory, entry.name) })
      } else if (entry.isDirectory()) {
        const children = await readdir(path.join(directory, entry.name), { withFileTypes: true })
        for (const child of children) {
          if (child.isFile() && supportedExtension(child.name)) {
            files.push({ filename: child.name, category: entry.name, location: path.join(directory, entry.name, child.name) })
          }
        }
      }
    }
    files.sort((a, b) => collator.compare(a.filename, b.filename) || a.filename.localeCompare(b.filename))
    const groups = new Map()
    for (const file of files) {
      const key = file.filename.toLowerCase()
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(file)
    }
    const locations = new Map()
    const uniqueFiles = []
    for (const group of groups.values()) {
      let file = group[0]
      if (group.length > 1) {
        const hashes = await Promise.all(group.map(item => fileHash(item.location)))
        if (hashes.some(hash => hash !== hashes[0])) {
          throw new Error(`Hay archivos distintos con el mismo nombre en la biblioteca: ${file.filename}`)
        }
        const book = catalog.books.find(item => item.filename.toLowerCase() === file.filename.toLowerCase())
        file = group.find(item => book && item.filename === book.filename && item.category === book.category) ||
          group.find(item => book && item.filename === book.filename) || file
      }
      uniqueFiles.push(file)
      locations.set(file.filename, file.location)
    }
    const existing = new Set(catalog.books.map(book => book.filename))
    const existingCaseFolded = new Set(catalog.books.map(book => book.filename.toLowerCase()))
    let nextId = catalog.books.reduce((max, book) => Math.max(max, book.id), 0)
    let changed = false
    for (const file of uniqueFiles) {
      if (!existing.has(file.filename)) {
        if (existingCaseFolded.has(file.filename.toLowerCase())) {
          throw new Error(`El nombre no coincide exactamente con el catálogo: ${file.filename}`)
        }
        if (nextId >= Number.MAX_SAFE_INTEGER) throw new Error('Se agotaron los números de catálogo')
        catalog.books.push({ id: ++nextId, filename: file.filename, category: file.category })
        existing.add(file.filename)
        existingCaseFolded.add(file.filename.toLowerCase())
        changed = true
      }
    }
    if (changed) {
      const temporaryPath = `${indexPath}.${randomUUID()}.tmp`
      try {
        await writeFile(temporaryPath, `${JSON.stringify(catalog, null, 2)}\n`, { flag: 'wx' })
        await rename(temporaryPath, indexPath)
      } finally {
        await unlink(temporaryPath).catch(error => { if (error.code !== 'ENOENT') throw error })
      }
    }
    return catalog.books.filter(book => locations.has(book.filename))
      .map(book => ({ ...book, location: locations.get(book.filename) }))
      .sort((a, b) => collator.compare(a.filename, b.filename) || a.filename.localeCompare(b.filename))
  } finally {
    await lock.close()
    await unlink(lockPath)
  }
}

export function createLibraryHandler(directory = libraryPath, indexPath = catalogPath) {
  return async (m, { conn, command, args = [], usedPrefix = '.' }) => {
    const query = args.join(' ').trim()
    if (command === 'libro' && !query) {
      return m.reply(`Indica el nombre o número del libro. Ejemplo: *${usedPrefix}libro 1*\nConsulta las categorías con *${usedPrefix}biblioteca*.`)
    }

    let books
    try {
      books = await loadBooks(directory, indexPath)
    } catch (error) {
      console.error('[biblioteca] No se pudo leer o actualizar el catálogo:', error)
      return m.reply('No pude acceder a la biblioteca o a su catálogo. Inténtalo de nuevo más tarde.')
    }

    if (!books.length) return m.reply('La biblioteca no contiene archivos compatibles en este momento.')
    if (command === 'biblioteca') {
      const categories = [...new Set(books.map(book => book.category))].sort(collator.compare)
      if (!query) {
        return sendList(m, `📚 *Biblioteca (${books.length} libros)*`,
          `Elige una categoría con *${usedPrefix}biblioteca <categoría>*:`,
          categories.map(category => `• ${category} (${books.filter(book => book.category === category).length})`))
      }
      const category = categories.find(name => normalize(name) === normalize(query))
      if (!category) return m.reply(`Categoría no encontrada. Consulta las opciones con *${usedPrefix}biblioteca*.`)
      const selected = books.filter(book => book.category === category)
      return sendList(m, `📚 *${category} (${selected.length} libros)*`,
        `Solicita uno con *${usedPrefix}libro <número o nombre>*:`,
        selected.map(book => `${book.id}. ${displayTitle(book.filename)}`))
    }

    const requestedTitle = title(query)
    const search = normalize(requestedTitle)
    if (!search) return m.reply(`Indica el nombre o número del libro. Consulta las categorías con *${usedPrefix}biblioteca*.`)
    const byId = /^\d+$/.test(query) ? books.find(book => book.id === Number(query)) : null
    const extension = supportedExtension(query)
    const eligible = extension ? books.filter(book => supportedExtension(book.filename) === extension) : books
    const literal = eligible.filter(book => title(book.filename) === requestedTitle)
    const exact = eligible.filter(book => normalize(title(book.filename)) === search)
    const matches = /^\d+$/.test(query) ? (byId ? [byId] : [])
      : literal.length ? literal : exact.length ? exact : eligible.filter(book => normalize(title(book.filename)).includes(search))

    if (!matches.length) return m.reply(`No encontré ese libro. Consulta los títulos con *${usedPrefix}biblioteca*.`)
    if (matches.length > 1) {
      return sendList(m, `📚 *Encontré ${matches.length} libros*`,
        `Elige uno con *${usedPrefix}libro <número>*:`, matches.map(book => `${book.id}. ${displayTitle(book.filename)}`))
    }

    return sendBook(m, conn, matches[0])
  }
}

const handler = createLibraryHandler()
handler.loadBooks = loadBooks
handler.help = ['biblioteca [categoría]', 'libro <número o nombre>']
handler.tags = ['tools']
handler.command = ['biblioteca', 'libro']

export default handler
