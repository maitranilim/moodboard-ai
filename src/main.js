import { MOOD_IDS } from './moods.js'
import { applyPalette, swatchColors } from './palette.js'
import { starter, generate, mixTitle, blend, swap, parseMix, mixHash, fromHash } from './studio.js'
import { alternatives } from './collection.js'
import { resolveMood } from './mood-resolver.js'
import { createBoard, icon } from './board.js'
import { createLightbox } from './lightbox.js'
import { setupSearch } from './search.js'
import {
  loadScheme,
  saveScheme,
  pushRecent,
  loadDraft,
  saveDraft,
  library,
  saveBoard,
  deleteBoard,
} from './storage.js'
import { download, printBoard, restoreBoard, extract } from './export.js'

const $ = (id) => document.getElementById(id)
let board = loadDraft() ?? starter()
let scheme = loadScheme()
const prefersDark = matchMedia('(prefers-color-scheme: dark)')
const effective = () => (scheme === 'system' ? (prefersDark.matches ? 'dark' : 'light') : scheme)
const previous = []
let request
let selected
let toastTimer
function toast(text) {
  clearTimeout(toastTimer)
  $('toast').textContent = text
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3500)
}

for (const button of document.querySelectorAll('[data-icon]')) icon(button, button.dataset.icon)
for (const dialog of document.querySelectorAll('dialog:not(#lightbox)')) {
  const close = document.createElement('button')
  close.className = 'icon close'
  close.ariaLabel = 'Close'
  icon(close, 'close')
  close.onclick = () => dialog.close()
  dialog.append(close)
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  })
}
const lightbox = createLightbox({
  dialog: $('lightbox'),
  image: $('lightboxImage'),
  title: $('lightboxTitle'),
  meta: $('lightboxMeta'),
  source: $('lightboxSource'),
  license: $('lightboxLicense'),
  prev: $('lightboxPrev'),
  next: $('lightboxNext'),
  close: $('lightboxClose'),
})
function colours() {
  return board.colours ?? swatchColors(blend(board.mix), effective()).map((s) => s.hex)
}
function paint() {
  const mode = effective()
  document.documentElement.dataset.scheme = mode
  icon($('themeToggle'), mode === 'dark' ? 'moon' : 'sun')
  $('themeToggle').ariaLabel = $('themeToggle').title = 'Colour scheme: ' + scheme
  applyPalette(blend(board.mix), mode)
  $('paletteStrip').replaceChildren(
    ...colours().map((hex) => {
      const swatch = document.createElement('button')
      swatch.style.background = hex
      swatch.ariaLabel = swatch.title = 'Copy ' + hex
      swatch.onclick = async () => {
        try {
          await navigator.clipboard.writeText(hex)
          toast('Copied ' + hex)
        } catch {
          toast('Colour ' + hex)
        }
      }
      return swatch
    }),
  )
}
$('themeToggle').onclick = () => {
  const system = prefersDark.matches ? 'dark' : 'light'
  const order = ['system', system === 'light' ? 'dark' : 'light', system]
  scheme = order[(order.indexOf(scheme) + 1) % order.length]
  saveScheme(scheme)
  paint()
  toast('Colour scheme: ' + scheme)
}
prefersDark.onchange = () => {
  if (scheme === 'system') paint()
}

const render = createBoard($('moodGrid'), {
  open: (i) =>
    lightbox.open(
      board.tiles.map((t) => t.photo),
      i,
    ),
  pin: (i) => {
    changeTile(i, { pinned: !board.tiles[i].pinned })
    $('moodGrid').children[i].querySelector('.pin').focus({ preventScroll: true })
  },
  edit: (i) => {
    selected = i
    $('imageName').textContent = board.tiles[i].photo.title
    for (const btn of $('sizes').children)
      btn.setAttribute(
        'aria-pressed',
        String(board.layout === 'mosaic' && board.tiles[i].size === btn.textContent.toLowerCase()),
      )
    $('earlier').disabled = i === 0
    $('later').disabled = i === board.tiles.length - 1
    $('edit').showModal()
  },
  move: (i, j) => commit({ ...board, tiles: swap(board.tiles, i, j) }),
  failed: (i, photo) => {
    if (board.tiles[i].photo !== photo || photo.id.startsWith('study:')) return
    // Never show a substitute with the failed image's attribution.
    const fallback = alternatives(resolveMood(board.mix.first), board.page).find(
      (p) => !board.tiles.some((t) => t.photo.id === p.id),
    )
    const tiles = board.tiles.slice()
    tiles[i] = { ...tiles[i], photo: fallback }
    board = { ...board, tiles }
    render(board)
    status()
    saveDraft(board)
  },
})

function status() {
  const pinned = board.tiles.filter((t) => t.pinned).length
  const local = board.tiles.filter((t) => t.photo.approximate).length
  $('count').textContent = board.tiles.length + ' images'
  const { first, second, weight } = board.mix
  $('mixerBtn').title = second
    ? weight + '% ' + first + ' · ' + (100 - weight) + '% ' + second
    : 'Mix two moods'
  $('pinInfo').querySelector('span').textContent = pinned + ' pinned'
  $('pinInfo').disabled = !pinned
  $('shuffleBtn').disabled = !!request || pinned === board.tiles.length
  $('sourceNote').textContent = [
    board.widened ? 'Includes related search results.' : '',
    local
      ? local + ' local reference' + (local === 1 ? '' : 's') + ' used where archive images were unavailable.'
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  $('sourceNote').hidden = !$('sourceNote').textContent
}
function display() {
  const words = board.name.split(' ')
  const last = document.createElement('em')
  last.textContent = words.pop()
  $('moodTitle').replaceChildren(words.length ? words.join(' ') + ' ' : '', last)
  document.title = board.name + ' — Moodboard AI'
  for (const id of ['grid', 'mosaic']) $(id).setAttribute('aria-pressed', String(board.layout === id))
  $('undo').hidden = !previous.length
  paint()
  render(board)
  status()
}
function cancel() {
  request?.abort()
  request = null
  $('loading').hidden = true
  $('board').inert = false
  $('board').removeAttribute('aria-busy')
  status()
}
function commit(next, { record = true, url = 'replace' } = {}) {
  cancel()
  if (record) {
    previous.push(board)
    if (previous.length > 24) previous.shift()
  }
  board = next
  if (url && location.hash !== mixHash(board.mix)) history[url + 'State'](null, '', mixHash(board.mix))
  display()
  if (!saveDraft(board)) toast('Storage unavailable. Export before leaving.')
}
function changeTile(i, patch) {
  const tiles = board.tiles.slice()
  tiles[i] = { ...tiles[i], ...patch }
  commit({ ...board, tiles, ...(patch.size && { layout: 'mosaic' }) })
}
$('cancel').onclick = cancel
$('undo').onclick = () => {
  if (previous.length) commit(previous.pop(), { record: false })
}
$('pinInfo').onclick = () => commit({ ...board, tiles: board.tiles.map((t) => ({ ...t, pinned: false })) })
for (const layout of ['grid', 'mosaic'])
  $(layout).onclick = () => {
    if (board.layout !== layout) commit({ ...board, layout })
  }
$('sizes').onclick = (e) => {
  const button = e.target.closest('button')
  if (!button) return
  $('edit').close()
  changeTile(selected, { size: button.textContent.toLowerCase() })
}
for (const [id, offset] of [
  ['earlier', -1],
  ['later', 1],
])
  $(id).onclick = () => {
    $('edit').close()
    const i = selected + offset
    commit({ ...board, tiles: swap(board.tiles, selected, i) })
    $('moodGrid').children[i].querySelector('.more').focus()
  }

async function search(mix, { refresh = false, navigate = false } = {}) {
  if (!mix) return toast('Type a mood or a phrase.')
  if (!navigate && board.tiles.every((t) => t.pinned)) return toast('Unpin an image first.')
  request?.abort()
  request = new AbortController()
  const { signal } = request
  $('loading').hidden = false
  $('loading').querySelector('span').textContent = 'Searching for ' + mixTitle(mix) + '…'
  $('board').inert = true
  $('board').setAttribute('aria-busy', 'true')
  status()
  try {
    const next = await generate(
      navigate ? starter() : board,
      mix,
      refresh ? board.page + 1 : 1,
      signal,
      refresh,
    )
    if (signal.aborted) return
    pushRecent(mix.first)
    if (mix.second) pushRecent(mix.second)
    commit(next, { url: navigate ? null : 'push' })
    if (mix.second) toast(mix.weight + '% ' + mix.first + ' · ' + (100 - mix.weight) + '% ' + mix.second)
  } catch {
    if (!signal.aborted) {
      cancel()
      toast('Search failed. Your board is unchanged.')
    }
  }
}
setupSearch((raw) => search(parseMix(raw)))
$('shuffleBtn').onclick = () => search(board.mix, { refresh: true })

for (const id of MOOD_IDS) $('moods').append(new Option(id, id))
function preview() {
  $('weightA').value = $('rangeA').value + '%'
  $('weightB').value = $('rangeB').value + '%'
  const mix = parseMix($('first').value, $('second').value, +$('rangeA').value)
  const samples = mix ? swatchColors(blend(mix), effective()) : []
  $('preview').replaceChildren(
    ...samples.map(({ hex }) => {
      const el = document.createElement('span')
      el.style.background = hex
      return el
    }),
  )
}
$('mixerBtn').onclick = () => {
  $('first').value = board.mix.first
  $('second').value = board.mix.second || (board.mix.first === 'melancholy' ? 'golden hour' : 'melancholy')
  $('rangeA').value = board.mix.second ? board.mix.weight : 70
  $('rangeB').value = 100 - Number($('rangeA').value)
  $('mixForm').querySelector('.error').textContent = ''
  preview()
  $('mixer').showModal()
}
$('mixForm').oninput = (e) => {
  if (e.target === $('rangeB')) $('rangeA').value = 100 - e.target.value
  else $('rangeB').value = 100 - $('rangeA').value
  preview()
}
$('mixForm').onsubmit = (e) => {
  e.preventDefault()
  const a = $('first').value,
    b = $('second').value
  if (!parseMix(a, b, 50)?.second) {
    $('mixForm').querySelector('.error').textContent = 'Enter two different moods.'
    return
  }
  $('mixer').close()
  search(parseMix(a, b, +$('rangeA').value))
}

$('sample').onclick = () => {
  $('extract').textContent = board.tiles.some((t) => t.pinned) ? 'Sample pinned images' : 'Sample all images'
  $('paletteDialog').showModal()
}
$('resetPalette').onclick = () => {
  $('paletteDialog').close()
  commit({ ...board, colours: null })
}
async function sample(tiles) {
  const snapshot = board
  toast('Sampling colours…')
  try {
    const result = await extract(tiles)
    if (board !== snapshot || request) return
    commit({ ...board, colours: result.colours })
    toast('Sampled ' + result.count + ' of ' + tiles.length + ' images')
  } catch (err) {
    toast(err.message)
  }
}
$('extract').onclick = () => {
  $('paletteDialog').close()
  const pinned = board.tiles.filter((t) => t.pinned)
  sample(pinned.length ? pinned : board.tiles)
}
$('extractOne').onclick = () => {
  $('edit').close()
  sample([board.tiles[selected]])
}

function naming(rename) {
  $('saveTitle').textContent = rename ? 'Rename board' : 'Save board'
  $('saveNote').hidden = rename
  $('saveNote').textContent = 'Saved in this browser on this device.'
  $('boardName').value = board.name
  $('confirmSave').textContent = rename ? 'Rename' : board.id ? 'Update board' : 'Save board'
  $('copy').hidden = rename || !board.id
  $('saveForm').onsubmit = (e) => {
    e.preventDefault()
    const name = $('boardName').value.trim()
    if (!name) return $('boardName').focus()
    const next = { ...board, name }
    if (!rename) {
      next.id = board.id ?? Date.now().toString()
      if (!saveBoard(next)) {
        $('saveNote').textContent = 'Cannot save. Check browser storage or export the board.'
        return
      }
      toast('Saved to My boards')
    }
    $('save').close()
    commit(next, { record: rename })
  }
  $('save').showModal()
  $('boardName').select()
}
$('copy').onclick = () => {
  const name = $('boardName').value.trim()
  if (!name) return $('boardName').focus()
  const next = { ...board, name, id: Date.now().toString() }
  if (!saveBoard(next)) return ($('saveNote').textContent = 'Cannot save. Check browser storage.')
  $('save').close()
  commit(next, { record: false })
  toast('Copy saved')
}
$('rename').onclick = () => naming(true)
$('saveBtn').onclick = () => naming(false)
function populate() {
  const boards = library()
  $('saved').textContent = boards.length ? '' : 'Save your first board to find it here.'
  for (const saved of boards) {
    const row = document.createElement('div')
    const open = document.createElement('button')
    const cover = new Image()
    cover.src = saved.tiles[0].photo.src
    cover.alt = ''
    open.append(cover, saved.name)
    open.onclick = () => {
      $('library').close()
      commit(saved, { url: 'push' })
    }
    const remove = document.createElement('button')
    remove.ariaLabel = 'Delete ' + saved.name
    remove.className = 'icon'
    icon(remove, 'trash')
    remove.onclick = () => {
      if (!confirm('Delete “' + saved.name + '” from My boards?')) return
      if (!deleteBoard(saved.id)) return ($('saved').textContent = 'Cannot update browser storage.')
      if (board.id === saved.id) {
        board = { ...board, id: null }
        saveDraft(board)
      }
      populate()
    }
    row.append(open, remove)
    $('saved').append(row)
  }
}
$('libraryBtn').onclick = () => {
  populate()
  $('library').showModal()
}
$('home').onclick = $('startOver').onclick = () => {
  $('library').close()
  commit(starter(), { url: 'push' })
  $('moodInput').value = ''
  $('clearBtn').hidden = true
}

$('exportBtn').onclick = () => {
  $('exportStatus').textContent = ''
  $('export').showModal()
}
$('png').onclick = async () => {
  $('png').disabled = true
  $('exportStatus').textContent = 'Preparing PNG…'
  try {
    await download(board, colours())
    $('export').close()
  } catch (err) {
    $('exportStatus').textContent = err.message
  } finally {
    $('png').disabled = false
  }
}
$('pdf').onclick = async () => {
  $('pdf').disabled = true
  $('exportStatus').textContent = 'Preparing images…'
  try {
    await Promise.all([...document.querySelectorAll('#moodGrid img')].map((img) => img.decode()))
    if (!$('export').open) return
    $('export').close()
    window.print()
  } catch {
    $('exportStatus').textContent = 'An image is still loading. Try printing again in a moment.'
  } finally {
    $('pdf').disabled = false
  }
}
window.onbeforeprint = () => printBoard(board, colours())
window.onafterprint = restoreBoard

function navigate() {
  const mix = fromHash(location.hash)
  if (location.hash === '#board') return
  if (!mix || (mix.first === 'golden hour' && !mix.second)) commit(starter(), { url: null })
  else search(mix, { navigate: true })
}
window.onhashchange = navigate
display()
if (location.hash && location.hash !== mixHash(board.mix)) navigate()
