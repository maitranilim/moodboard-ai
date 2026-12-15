import { PROVIDERS, withTimeout } from './providers.js'
import { relatedMoods } from './mood-resolver.js'

/**
 * Turns a resolved mood into a board's worth of images.
 *
 * The strategy is API-first and widens only as far as it has to:
 *
 *   1. verbatim  — the visitor's own words, sent to the APIs untouched
 *   2. mood      — the curated search terms for the mood they resolved to
 *   3. related   — terms borrowed from the nearest neighbouring moods
 *   4. generic   — a broad aesthetic query, still a real search
 *
 * Local alternatives are selected after the two mood pools have been combined.
 */
/** @typedef {import('./providers.js').Photo} Photo */
/** @typedef {import('./moods.js').Mood} Mood */

const [openverse, artic, wikimedia, met] = PROVIDERS

/** Broad queries used when a mood's own vocabulary runs dry. */
const GENERIC_QUERIES = ['atmospheric landscape']

/** Bounded in-memory cache, keyed by query + page. */
const cache = new Map()
const CACHE_LIMIT = 60

function cacheGet(key) {
  if (!cache.has(key)) return null
  const value = cache.get(key)
  cache.delete(key) // re-insert to keep LRU ordering
  cache.set(key, value)
  return value
}

function cacheSet(key, value) {
  cache.set(key, value)
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value)
}

export function clearImageCache() {
  cache.clear()
}

/**
 * Build the ordered search plan for a resolution.
 * @param {import('./mood-resolver.js').Resolution} resolution
 */
export function buildSearchPlan(resolution) {
  const { mood, query } = resolution
  const steps = []
  const seen = new Set()

  const add = (tier, text, providers) => {
    const trimmed = String(text ?? '').trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    steps.push({ tier, query: trimmed, providers })
  }

  // Prefer the phrase over a broad alias (e.g. "golden hour" over "golden").
  add('verbatim', query, [openverse, artic, wikimedia])
  mood.terms.forEach((term, index) =>
    add(
      'mood',
      term,
      index === 0 ? [wikimedia, openverse] : index === 1 ? [wikimedia, artic] : [met, wikimedia],
    ),
  )
  if (!query.includes(' ')) add('mood', mood.id, [openverse, wikimedia])
  for (const neighbour of relatedMoods(mood, 1)) {
    add('related', neighbour.terms[0], [wikimedia, openverse])
  }

  // 4. Still a real API search, just a broad one.
  for (const generic of GENERIC_QUERIES) add('generic', generic, [openverse, artic])

  return steps
}

/**
 * Titles that carry no identity. Matching on these would collapse every
 * untitled artwork in a museum collection into a single tile.
 */
const GENERIC_TITLES = new Set([
  'untitled',
  'unknown',
  'no title',
  'photo',
  'photograph',
  'image',
  'random photograph',
])

/** Keys used to spot the same image arriving from two providers. */
export function dedupeKeys(photo) {
  const src = photo.src.split('?')[0].toLowerCase()
  const title = photo.title
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b\d{1,4}\b/g, '') // "Sunset 01" and "Sunset 02" are near-duplicates
    .trim()
    .slice(0, 48)

  // Only match on the title when it actually identifies the image.
  const titleIsUsable = title.length > 8 && !GENERIC_TITLES.has(title) && !photo.approximate

  return [photo.id, src, titleIsUsable ? `t:${title}` : null].filter(Boolean)
}

/** Round-robin by provider so one source cannot dominate the top of the grid. */
function interleave(photos) {
  const buckets = new Map()
  for (const photo of photos) {
    if (!buckets.has(photo.provider)) buckets.set(photo.provider, [])
    buckets.get(photo.provider).push(photo)
  }

  const lists = [...buckets.values()]
  const out = []
  for (let index = 0; out.length < photos.length; index += 1) {
    let placed = false
    for (const list of lists) {
      if (index < list.length) {
        out.push(list[index])
        placed = true
      }
    }
    if (!placed) break
  }
  return out
}

/**
 * @param {import('./mood-resolver.js').Resolution} resolution
 * @param {object} [options]
 * @param {AbortSignal} [options.signal]
 * @param {number} [options.count]
 * @param {number} [options.page]
 */
export async function collectImages(resolution, { signal, count = 12, page = 1 } = {}) {
  const key = JSON.stringify([resolution.query, page, count])
  const cached = cacheGet(key)
  if (cached) return cached
  const photos = []
  const taken = new Set()
  const requestSignal = withTimeout(signal, 6500)
  let widenedTo = 'verbatim'
  for (const step of buildSearchPlan(resolution)) {
    if (photos.length >= count || requestSignal.aborted) break
    // Stable page sizes avoid overlap when earlier providers return fewer results.
    const batches = await Promise.allSettled(
      step.providers.map((p) => p.search(step.query, { signal: requestSignal, limit: 10, page })),
    )
    const batch = interleave(batches.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])))
    for (const photo of batch) {
      const keys = dedupeKeys(photo)
      if (keys.some((k) => taken.has(k))) continue
      keys.forEach((k) => taken.add(k))
      photos.push(photo)
      widenedTo = step.tier
      if (photos.length === count) break
    }
  }
  const result = { photos, widenedTo }
  if (photos.length && !requestSignal.aborted) cacheSet(key, result)
  return result
}
