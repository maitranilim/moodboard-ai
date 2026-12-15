import { resolveMood, toLabel, normalise } from './mood-resolver.js'
import { collection, alternatives } from './collection.js'
import { collectImages, dedupeKeys } from './image-service.js'

export const sizes = [
  'wide',
  'square',
  'tall',
  'tall',
  'square',
  'tall',
  'square',
  'tall',
  'wide',
  'square',
  'panorama',
  'panorama',
]

export function starter() {
  return {
    name: 'Golden Hour',
    mix: { first: 'golden hour', second: '', weight: 100 },
    page: 1,
    layout: 'mosaic',
    colours: ['#462e21', '#986038', '#d4964e', '#f0cb8e', '#f7e5c5'],
    tiles: sizes.map((size, i) => ({ photo: collection[i], size, pinned: false })),
  }
}

export function parseMix(first, second = '', weight = 50) {
  const a = normalise(first.slice(0, 64))
  const b = normalise(second.slice(0, 64))
  if (!a) return null
  if (!b || a === b || weight >= 100) return { first: a, second: '', weight: 100 }
  if (weight <= 0) return { first: b, second: '', weight: 100 }
  return { first: a, second: b, weight: Number.isFinite(+weight) ? Math.round(+weight) : 50 }
}

export function mixHash(mix) {
  return (
    '#' +
    encodeURIComponent(mix.first) +
    (mix.second ? '+' + encodeURIComponent(mix.second) + '@' + mix.weight : '')
  )
}

export function fromHash(hash) {
  try {
    const [a, b = '', weight] = hash.slice(1).split(/[+@]/)
    return parseMix(decodeURIComponent(a), decodeURIComponent(b), weight)
  } catch {
    return null
  }
}

export function mixTitle(mix) {
  return [mix.first, mix.second].filter(Boolean).map(toLabel).join(' + ')
}

export function blend(mix) {
  const a = resolveMood(mix.first).mood
  if (!mix.second) return a
  const b = resolveMood(mix.second).mood
  const ratio = (100 - mix.weight) / 100
  // Hue follows the short arc, including across red at 0 degrees.
  const delta = ((b.hue - a.hue + 540) % 360) - 180
  return {
    hue: (a.hue + delta * ratio + 360) % 360,
    chroma: a.chroma + (b.chroma - a.chroma) * ratio,
    lift: a.lift + (b.lift - a.lift) * ratio,
  }
}

// Distribute the rounded quota across free slots, keeping pins and frame sizes intact.
export function compose(tiles, pools, weight, excluded = []) {
  const seen = new Set(excluded.flatMap(dedupeKeys))
  for (const tile of tiles) if (tile.pinned) dedupeKeys(tile.photo).forEach((key) => seen.add(key))
  function take(pool) {
    if (!pool) return
    for (const photo of pool) {
      const keys = dedupeKeys(photo)
      if (keys.some((key) => seen.has(key))) continue
      keys.forEach((key) => seen.add(key))
      return photo
    }
  }
  let n = 0
  return tiles.map((tile) => {
    if (tile.pinned) return tile
    const a = Math.round(((n + 1) * weight) / 100) > Math.round((n * weight) / 100)
    n++
    const [first, second] = a ? pools : [pools[1], pools[0]]
    const photo = take(first?.live) ?? take(second?.live) ?? take(first?.local) ?? take(second?.local)
    return photo ? { ...tile, photo } : tile
  })
}

export async function generate(board, mix, page, signal, refresh) {
  const pools = await Promise.all(
    [mix.first, mix.second].filter(Boolean).map(async (query) => {
      const resolution = resolveMood(query)
      const result = await collectImages(resolution, { signal, page, count: sizes.length })
      return { live: result.photos, local: alternatives(resolution, page), tier: result.widenedTo }
    }),
  )
  signal.throwIfAborted()
  const tiles = compose(board.tiles, pools, mix.weight, refresh ? board.tiles.map((t) => t.photo) : [])
  return {
    ...board,
    tiles,
    mix,
    page,
    colours: null,
    widened: pools.some((p) => ['related', 'generic'].includes(p.tier)),
    ...(!refresh && { name: mixTitle(mix), id: null }),
  }
}

export function swap(tiles, from, to) {
  const next = tiles.slice()
  next[from] = tiles[to]
  next[to] = tiles[from]
  return next
}

// Both the editor and the exporter use this packing order.
export function frames(tiles, layout, columns) {
  const used = new Set()
  const rects = []
  for (const tile of tiles) {
    const [w, h] =
      layout === 'grid' ? [1, 2] : { wide: [2, 3], panorama: [2, 2], tall: [1, 3], square: [1, 2] }[tile.size]
    let i = 0
    const cells = Array.from({ length: w * h }, (_, j) => Math.floor(j / w) * columns + (j % w))
    while ((i % columns) + w > columns || cells.some((offset) => used.has(i + offset))) i++
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) used.add(i + row * columns + col)
    }
    rects.push({ x: i % columns, y: Math.floor(i / columns), w, h })
  }
  return rects
}
