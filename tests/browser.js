import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'

let browser
const origin = 'http://localhost:4173'
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
})
after(async () => {
  await browser?.close()
})

// Serve actual static files through Playwright and control all archive traffic.
// The checks run offline so provider uptime cannot change the CI result.
async function open(t, options = {}) {
  const page = await browser.newPage({ reducedMotion: 'reduce', ...options })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    const file = url.pathname.slice(1) || 'index.html'
    return route.fulfill({ path: file })
  })
  await page.goto(origin)
  await page.waitForSelector('.tile')
  return page
}
const sources = (p) => p.locator('.tile img').evaluateAll((imgs) => imgs.map((img) => img.src))
const ready = (p) => p.waitForSelector('#loading', { state: 'hidden' })

test('Pin, shuffle, undo, resize, drag, save, recover and delete', async (t) => {
  const p = await open(t)
  const start = await sources(p)
  assert.equal(start.length, 12)
  await p.locator('.pin').first().click()
  await p.click('#shuffleBtn')
  await ready(p)
  const shuffled = await sources(p)
  assert.equal(shuffled[0], start[0])
  assert.equal(shuffled.filter((src) => start.includes(src)).length, 1)
  assert.equal(await p.locator('#sourceNote').isVisible(), true)
  await p.click('#undo')
  assert.deepEqual(await sources(p), start)
  await p.locator('.more').first().click()
  await p.getByText('Tall', { exact: true }).click()
  assert.equal(
    await p
      .locator('.tile')
      .first()
      .evaluate((el) => el.style.gridColumn),
    '1 / span 1',
  )
  await p.click('#grid')
  const first = p.locator('.open').first()
  await first.dragTo(p.locator('.open').nth(1))
  assert.equal((await sources(p))[1], start[0])
  assert.equal(await p.locator('#lightbox').isVisible(), false)
  await p.click('#saveBtn')
  await p.fill('#boardName', 'Autumn light')
  await p.click('#confirmSave')
  await p.reload()
  assert.equal(await p.textContent('h1'), 'Autumn light')
  await p.click('#home')
  await p.click('#libraryBtn')
  await p.click('#saved button')
  assert.equal((await sources(p))[1], start[0])
  assert.equal(await p.locator('.pin').nth(1).getAttribute('aria-pressed'), 'true')
  assert.equal(await p.getAttribute('#grid', 'aria-pressed'), 'true')
  await p.click('#libraryBtn')
  p.once('dialog', (d) => d.accept())
  await p.click('#saved .icon')
  await p.waitForSelector('#saved button', { state: 'detached' })
})

test('Mix two searches and sample images. Preserve the ratio and pins on shuffle.', async (t) => {
  const p = await open(t)
  await p.route('https://api.openverse.org/**', (route) => {
    const url = new URL(route.request().url())
    const query = url.searchParams.get('q')
    const results = Array.from({ length: 12 }, (_, i) => {
      const id = query + '-' + url.searchParams.get('page') + '-' + i
      return {
        id,
        title: 'Photo',
        url: 'https://cdn.example/' + id + '.jpg',
        creator: 'Photographer',
        license: 'by',
      }
    })
    return route.fulfill({ json: { results }, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await p.route('https://cdn.example/**', (r) =>
    r.fulfill({ path: 'assets/62.jpg', headers: { 'Access-Control-Allow-Origin': '*' } }),
  )
  await p.click('#mixerBtn')
  await p.fill('#first', 'serene')
  await p.fill('#second', 'golden')
  await p.fill('#rangeB', '25')
  assert.equal(await p.inputValue('#rangeA'), '75')
  await p.click('#mixForm .primary')
  await ready(p)
  assert.equal(new URL(p.url()).hash, '#serene+golden@75')
  assert.equal((await sources(p)).filter((s) => s.includes('serene')).length, 9)
  await p.locator('.pin').first().click()
  await p.click('#shuffleBtn')
  await ready(p)
  assert.equal((await sources(p)).filter((s) => s.includes('-2-')).length, 11)
  await p.click('#sample')
  await p.click('#extract')
  await p.getByText('Sampled 1 of 1 images').waitFor()
  await p.reload()
  assert.equal(await p.textContent('h1'), 'Serene + Golden')
  await p.locator('.open').first().click()
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.getAttribute('#lightboxImage', 'src'), (await sources(p))[1])
  await p.keyboard.press('Escape')
})

test('Export a real PNG and a print view with linked credits', async (t) => {
  const p = await open(t)
  await p.click('#exportBtn')
  const pending = p.waitForEvent('download')
  await p.click('#png')
  const download = await pending
  const bytes = await readFile(await download.path())
  assert.equal(bytes.toString('ascii', 1, 4), 'PNG')
  assert.equal(bytes.readUInt32BE(16), 2048)
  assert.ok(bytes.length > 100000)
  await p.evaluate(() => {
    window.print = () => window.dispatchEvent(new Event('beforeprint'))
  })
  await p.click('#exportBtn')
  await p.click('#pdf')
  await p.waitForFunction(() => document.querySelectorAll('#printBoard img').length === 12)
  assert.equal(await p.locator('#printBoard img').count(), 12)
  assert.equal(await p.locator('#printBoard a[href]').count(), 24)
  const pdf = await p.pdf({ preferCSSPageSize: true })
  assert.ok(pdf.length > 100000)
  assert.equal(pdf.toString('latin1').match(/\/Subtype\s*\/Image\b/g)?.length, 12)
  await p.waitForFunction(() => document.querySelectorAll('#moodGrid img').length === 12)
})

test('Mobile keyboard search, theme, cancellation and corrupt storage recovery', async (t) => {
  const p = await open(t, { viewport: { width: 360, height: 780 }, hasTouch: true })
  await p.evaluate(() => localStorage.setItem('moodboard:draft:v1', '{'))
  await p.reload()
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360)
  await p.click('#themeToggle')
  assert.equal(await p.getAttribute('html', 'data-scheme'), 'dark')
  await p.keyboard.press('/')
  await p.keyboard.type('seren')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  await ready(p)
  assert.equal(await p.textContent('h1'), 'Serene')
  await p.route('https://api.openverse.org/**', async (route) => {
    await new Promise((r) => setTimeout(r, 250))
    await route.abort()
  })
  await p.click('#shuffleBtn')
  await p.click('#cancel')
  assert.equal(await p.getAttribute('#board', 'aria-busy'), null)
  assert.equal(await p.textContent('h1'), 'Serene')
})

test('Cross-origin restrictions leave PDF available and colour sampling reports failure', async (t) => {
  const p = await open(t)
  await p.route('https://api.openverse.org/**', (r) =>
    r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        results: Array.from({ length: 12 }, (_, i) => ({
          id: i,
          title: 'Image',
          url: 'https://blocked.example/' + i + '.jpg',
        })),
      },
    }),
  )
  await p.route('https://blocked.example/**', (r) =>
    r.fulfill({
      path: 'assets/35.jpg',
      headers: { 'Access-Control-Allow-Origin': 'https://blocked.example' },
    }),
  )
  await p.fill('#moodInput', 'botanical')
  await p.press('#moodInput', 'Enter')
  await ready(p)
  await p.locator('.more').first().click()
  await p.click('#extractOne')
  await p.getByText(/block colour sampling/).waitFor()
  await p.click('#exportBtn')
  await p.click('#png')
  await p.getByText(/could not be read for PNG/).waitFor()
  assert.equal(await p.isEnabled('#pdf'), true)
})
