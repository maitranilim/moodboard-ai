/**
 * localStorage helpers.
 *
 * Every access is guarded: Safari in private mode and browsers with site data
 * blocked throw on read as well as write, and a preference is never worth
 * breaking the page over.
 */

const THEME_KEY = 'moodboard:scheme'
const RECENT_KEY = 'moodboard:recent'
const RECENT_LIMIT = 6

function read(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* preference is best-effort */
  }
}

/** @returns {'light'|'dark'|'system'} */
export function loadScheme() {
  const stored = read(THEME_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

/** @param {'light'|'dark'|'system'} scheme */
export function saveScheme(scheme) {
  write(THEME_KEY, scheme)
}

/** @returns {string[]} */
export function loadRecent() {
  try {
    const parsed = JSON.parse(read(RECENT_KEY) ?? '[]')
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === 'string').slice(0, RECENT_LIMIT)
      : []
  } catch {
    return []
  }
}

/** Most recent first, de-duplicated, capped. */
export function pushRecent(query) {
  const trimmed = String(query ?? '').trim()
  if (!trimmed) return loadRecent()

  const next = [trimmed, ...loadRecent().filter((item) => item !== trimmed)].slice(0, RECENT_LIMIT)
  write(RECENT_KEY, JSON.stringify(next))
  return next
}

const LIBRARY = 'moodboard:library:v1'
const DRAFT = 'moodboard:draft:v1'

function valid(board) {
  return (
    board &&
    typeof board.name === 'string' &&
    typeof board.mix?.first === 'string' &&
    typeof board.mix.second === 'string' &&
    Number.isInteger(board.mix.weight) &&
    board.mix.weight >= 0 &&
    board.mix.weight <= 100 &&
    Number.isInteger(board.page) &&
    board.page > 0 &&
    ['mosaic', 'grid'].includes(board.layout) &&
    Array.isArray(board.tiles) &&
    board.tiles.length === 12 &&
    board.tiles.every(
      (tile) =>
        ['square', 'wide', 'tall', 'panorama'].includes(tile?.size) &&
        typeof tile.photo?.id === 'string' &&
        /^(https?:\/\/|assets\/\d+\.jpg$)/i.test(tile.photo.src) &&
        (!tile.photo.full || /^https?:\/\//i.test(tile.photo.full)) &&
        typeof tile.photo.title === 'string',
    ) &&
    (!board.colours ||
      (Array.isArray(board.colours) && board.colours.every((c) => /^#[a-f0-9]{6}$/i.test(c))))
  )
}

export function loadDraft() {
  try {
    const board = JSON.parse(read(DRAFT))
    return valid(board) ? board : null
  } catch {
    return null
  }
}

export function library() {
  try {
    const boards = JSON.parse(read(LIBRARY))
    return Array.isArray(boards) ? boards.filter(valid) : []
  } catch {
    return []
  }
}

// Report failed saves to the user. Never evict a collection to make room.
function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export const saveDraft = (board) => persist(DRAFT, board)
export const saveBoard = (board) => persist(LIBRARY, [board, ...library().filter((b) => b.id !== board.id)])
export const deleteBoard = (id) =>
  persist(
    LIBRARY,
    library().filter((board) => board.id !== id),
  )
