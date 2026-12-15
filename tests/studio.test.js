import { test } from 'node:test'
import assert from 'node:assert/strict'
import { starter, frames, compose, blend, parseMix, fromHash, mixHash } from '../src/studio.js'
import { collection, alternatives } from '../src/collection.js'
import { resolveMood } from '../src/mood-resolver.js'
import { dominant } from '../src/export.js'
import { PROVIDERS } from '../src/providers.js'
import { buildSearchPlan } from '../src/image-service.js'

test('Mix URLs preserve phrases, legacy links and endpoints', () => {
  const mix = parseMix(' Melancholy ', 'Golden Hour', 70)
  assert.deepEqual(fromHash(mixHash(mix)), mix)
  assert.deepEqual(fromHash('#hygge'), parseMix('hygge'))
  assert.equal(fromHash('#%XX'), null)
  assert.equal(parseMix('dreamy', 'calm', 0).first, 'calm')
  assert.equal(parseMix('dreamy', 'calm', 100).second, '')
  assert.equal(parseMix('dreamy', 'dreamy', 30).weight, 100)
  assert.equal(resolveMood('constructor').matchType, 'novel')
  assert.equal(
    buildSearchPlan(resolveMood('golden hour')).some((step) => step.query === 'golden'),
    false,
  )
  const mood = blend(mix)
  assert.ok(mood.hue > 225 || mood.hue < 44)
})
test('A mixed board distributes weights over free slots without repeating a pinned image', () => {
  const { tiles } = starter()
  tiles[3].pinned = true
  tiles[4].pinned = true
  const next = compose(tiles, [{ live: collection.slice(0, 12) }, { live: collection.slice(12) }], 70)
  assert.equal(next[3], tiles[3])
  assert.equal(next[4], tiles[4])
  assert.equal(new Set(next.map((t) => t.photo.id)).size, 12)
  assert.equal(next.filter((t) => collection.indexOf(t.photo) >= 12).length, 3)
})
test('Offline shuffle has a full board of alternatives with correct credits', () => {
  const { tiles } = starter()
  const original = tiles.map((t) => t.photo)
  const local = alternatives(resolveMood('golden hour'), 2)
  const next = compose(tiles, [{ live: [], local }], 100, original)
  assert.equal(new Set([...original, ...next.map((t) => t.photo)].map((p) => p.id)).size, 24)
  assert.ok(
    next.every((t) => t.photo.approximate && t.photo.sourceUrl && t.photo.creator && t.photo.licenseUrl),
  )
})
test('Resizing or reordering cannot overlap cells at either breakpoint', () => {
  const { tiles } = starter()
  for (const columns of [2, 4]) {
    for (const layout of ['mosaic', 'grid']) {
      for (let i = 0; i < 12; i++) {
        for (const size of ['square', 'tall', 'wide', 'panorama']) {
          const occupied = new Set()
          tiles[i].size = size
          for (const { x, y, w, h } of frames(tiles, layout, columns)) {
            assert.ok(x + w <= columns)
            for (let row = y; row < y + h; row++)
              for (let col = x; col < x + w; col++) {
                const cell = row * columns + col
                assert.equal(occupied.has(cell), false)
                occupied.add(cell)
              }
          }
        }
      }
    }
  }
})
test('Colour extraction ignores transparent pixels and orders distinct colours by lightness', () => {
  assert.deepEqual(dominant([250, 250, 250, 255, 0, 255, 255, 0, 1, 2, 3, 255, 3, 2, 1, 255]), [
    '#020202',
    '#fafafa',
  ])
})
test('The Met uses paginated v1.1 search and v1 object detail', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(new URL(url))
    return Response.json(
      calls.length === 1
        ? { objectIDs: [55] }
        : { objectID: 55, isPublicDomain: true, primaryImageSmall: 'https://example.org/a.jpg' },
    )
  })
  const photos = await PROVIDERS.find((p) => p.id === 'met').search('sun', { page: 3, limit: 6 })
  assert.equal(calls[0].pathname, '/public/collection/v1.1/search')
  assert.equal(calls[0].searchParams.get('offset'), '12')
  assert.equal(calls[1].pathname, '/public/collection/v1/objects/55')
  assert.equal(photos[0].id, 'met:55')
})
