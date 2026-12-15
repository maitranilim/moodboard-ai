import { frames } from './studio.js'

// Load into a separate image. A normal <img> may display fine but still taint a canvas.
async function readable(photo) {
  for (const url of new Set([photo.src, photo.full].filter(Boolean))) {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.referrerPolicy = 'no-referrer'
    image.src = url
    const loaded = await Promise.race([
      image.decode().then(
        () => true,
        () => false,
      ),
      new Promise((resolve) => setTimeout(() => resolve(false), 5000)),
    ])
    if (loaded) return image
    image.removeAttribute('src')
  }
  return null
}

// Quantise a small equal-area sample of each image, then keep dominant, distinct colours.
export function dominant(pixels) {
  const bins = new Map()
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const key = (pixels[i] >> 5) * 64 + (pixels[i + 1] >> 5) * 8 + (pixels[i + 2] >> 5)
    const entry = bins.get(key) ?? { count: 0, sum: [0, 0, 0] }
    entry.count++
    for (let j = 0; j < 3; j++) entry.sum[j] += pixels[i + j]
    bins.set(key, entry)
  }
  const ranked = [...bins.values()]
    .sort((a, b) => b.count - a.count)
    .map((b) => b.sum.map((v) => Math.round(v / b.count)))
  const picked = []
  for (const gap of [60, 30, 1]) {
    for (const colour of ranked) {
      if (picked.length === 5) break
      if (picked.every((c) => Math.hypot(...c.map((v, j) => v - colour[j])) >= gap)) picked.push(colour)
    }
  }
  const luma = ([r, g, b]) => r * 0.21 + g * 0.72 + b * 0.07
  return picked
    .sort((a, b) => luma(a) - luma(b))
    .map((c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''))
}

export async function extract(tiles) {
  const images = (await Promise.all(tiles.map((t) => readable(t.photo)))).filter(Boolean)
  if (!images.length) throw new Error('These hosts block colour sampling. Try another image.')
  const canvas = document.createElement('canvas')
  canvas.width = 48 * images.length
  canvas.height = 48
  const ctx = canvas.getContext('2d')
  images.forEach((image, i) => ctx.drawImage(image, 48 * i, 0, 48, 48))
  const colours = dominant(ctx.getImageData(0, 0, canvas.width, 48).data)
  if (!colours.length) throw new Error('No opaque colours found.')
  return { colours, count: images.length }
}

function cover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const sw = w / scale,
    sh = h / scale
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h)
}

function credit(photo, i) {
  const label = [photo.title, photo.creator, photo.provider, photo.license].filter(Boolean).join(' · ')
  return [i + 1 + '. ' + label, photo.sourceUrl, photo.licenseUrl].filter(Boolean)
}
const note = 'Images cropped to fit. Check individual licences before reuse.'

export async function download(board, colours) {
  const images = await Promise.all(board.tiles.map((t) => readable(t.photo)))
  const missing = images.filter((img) => !img).length
  if (missing)
    throw new Error(
      missing +
        ' image(s) could not be read for PNG. Use Print / Save as PDF to keep visible images and credits.',
    )
  const rects = frames(board.tiles, board.layout, 4)
  const height = Math.max(...rects.map((r) => r.y + r.h)) * 240
  const canvas = document.createElement('canvas')
  const lines = board.tiles.flatMap(({ photo }, i) =>
    credit(photo, i).flatMap((text) => text.match(/[\s\S]{1,128}/gu) ?? []),
  )
  canvas.width = 2048
  canvas.height = height + 376 + lines.length * 30
  if (canvas.height > 12000) throw new Error('This credit list is too long for PNG. Use Print / Save as PDF.')
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fbfaf6'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#22211e'
  ctx.font = 'italic 88px Newsreader,serif'
  ctx.fillText(board.name, 72, 128, 1180)
  colours.forEach((colour, i) => {
    ctx.fillStyle = colour
    ctx.fillRect(1300 + i * 136, 52, 136, 66)
    ctx.fillStyle = '#22211e'
    ctx.font = '21px monospace'
    ctx.fillText(colour, 1310 + i * 136, 150)
  })
  rects.forEach(({ x, y, w, h }, i) => {
    const left = 72 + x * 480,
      top = 200 + y * 240
    cover(ctx, images[i], left, top, w * 480 - 16, h * 240 - 16)
    ctx.fillStyle = '#fbfaf6'
    ctx.fillRect(left, top, 46, 36)
    ctx.fillStyle = '#22211e'
    ctx.font = '20px sans-serif'
    ctx.fillText(String(i + 1), left + 10, top + 25)
  })
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText('Moodboard AI   /   ' + note, 72, height + 248)
  ctx.font = '22px sans-serif'
  lines.forEach((line, i) => ctx.fillText(line, 72, height + 304 + i * 30, 1904))
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG unavailable. Try Print / Save as PDF.')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = board.name.replace(/[^a-z0-9 -]/gi, '_') + '.png'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

// Print through regular images so even non-CORS archives work. One sheet for
// the composition, followed by as many pages of linked credits as needed.
export function printBoard(board, colours) {
  const root = document.querySelector('#printBoard')
  if (root.hasChildNodes()) return
  const title = document.createElement('h1')
  title.textContent = board.name
  const strip = document.createElement('div')
  strip.className = 'printPalette'
  for (const colour of colours) {
    const swatch = document.createElement('span')
    swatch.style.borderTop = '7mm solid ' + colour
    swatch.textContent = colour
    strip.append(swatch)
  }
  const grid = document.createElement('div')
  grid.className = 'printGrid'
  const rects = frames(board.tiles, board.layout, 4)
  const rows = Math.max(...rects.map((r) => r.y + r.h))
  grid.style.width = Math.min(180, 1720 / rows) + 'mm'
  grid.style.aspectRatio = '8 / ' + rows
  const credits = document.createElement('section')
  const heading = document.createElement('h2')
  heading.textContent = 'Image credits'
  credits.append(heading, note)
  board.tiles.forEach(({ photo }, i) => {
    const { x, y, w, h } = rects[i]
    const cell = document.createElement('div')
    Object.assign(cell.style, {
      left: x * 25 + '%',
      top: (y * 100) / rows + '%',
      width: w * 25 + '%',
      height: (h * 100) / rows + '%',
    })
    // beforeprint is synchronous. Reuse the decoded image rather than
    // starting a second request that might finish after the page is captured.
    const img = document.querySelector('#moodGrid').children[i].querySelector('img')
    const num = document.createElement('span')
    num.textContent = i + 1
    cell.append(img, num)
    grid.append(cell)
    const p = document.createElement('p')
    for (const line of credit(photo, i)) {
      const a = document.createElement('a')
      if (/^https?:\/\//i.test(line)) a.href = line
      a.textContent = line
      p.append(a)
    }
    credits.append(p)
  })
  root.replaceChildren(title, strip, grid, credits)
}

export function restoreBoard() {
  const root = document.querySelector('#printBoard')
  const buttons = document.querySelectorAll('#moodGrid .open')
  root.querySelectorAll('img').forEach((img, i) => {
    if (!buttons[i].querySelector('img')) buttons[i].prepend(img)
  })
  root.replaceChildren()
}
