import { frames } from './studio.js'

export function icon(button, id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  svg.setAttribute('aria-hidden', 'true')
  use.setAttribute('href', 'assets/icons.svg#' + id)
  svg.append(use)
  button.querySelector('svg')?.remove()
  button.prepend(svg)
}

export function createBoard(grid, handlers) {
  const template = document.querySelector('#tile')
  for (const button of template.content.querySelectorAll('[data-icon]')) icon(button, button.dataset.icon)
  const narrow = matchMedia('(max-width: 760px)')
  let board
  function arrange() {
    const columns = narrow.matches ? 2 : 4
    const positions = frames(board.tiles, board.layout, columns)
    grid.style.setProperty('--columns', columns)
    positions.forEach(({ x, y, w, h }, i) => {
      const tile = grid.children[i]
      tile.style.gridColumn = x + 1 + ' / span ' + w
      tile.style.gridRow = y + 1 + ' / span ' + h
    })
  }
  narrow.addEventListener('change', arrange)

  // Use a dedicated touch handle so scrolling across photographs stays native.
  function drag(event) {
    if (event.button !== 0 || !event.isPrimary) return
    const tile = event.target.closest('.tile')
    if (
      !tile ||
      (event.pointerType !== 'mouse' && !event.target.closest('.grip')) ||
      event.target.closest('.pin,.more')
    )
      return
    const control = event.target.closest('button')
    let target,
      dragging = false
    function move(e) {
      if (e.pointerId !== event.pointerId) return
      if (!dragging && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 7) return
      dragging = true
      control.setPointerCapture(event.pointerId)
      tile.classList.add('dragging')
      target?.classList.remove('drop')
      target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tile')
      if (target && target !== tile) target.classList.add('drop')
    }
    function end(e) {
      if (e.pointerId !== event.pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      tile.classList.remove('dragging')
      target?.classList.remove('drop')
      if (!dragging || e.type === 'pointercancel') return
      // Prevent the click that follows pointerup from opening the lightbox.
      const block = (e) => e.stopImmediatePropagation()
      grid.addEventListener('click', block, { capture: true, once: true })
      setTimeout(() => grid.removeEventListener('click', block, true), 0)
      if (tile.isConnected && target && target !== tile)
        handlers.move(+tile.dataset.index, +target.dataset.index)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  grid.addEventListener('pointerdown', drag)
  grid.addEventListener('dragstart', (event) => event.preventDefault())

  function render(next) {
    const last = board
    board = next
    const nodes = board.tiles.map(({ photo, pinned }, i) => {
      if (last?.tiles[i] === board.tiles[i]) return grid.children[i]
      const node = template.content.firstElementChild.cloneNode(true)
      node.dataset.index = i
      const img = node.querySelector('img')
      const open = node.querySelector('.open')
      const pin = node.querySelector('.pin')
      const edit = () => handlers.edit(i)
      img.alt = photo.alt
      img.onerror = () => {
        if (!node.isConnected) return
        if (photo.full && img.getAttribute('src') !== photo.full) {
          img.src = photo.full
          return
        }
        img.onerror = null
        handlers.failed(i, photo)
      }
      img.src = photo.src
      node.querySelector('.caption').textContent = photo.creator + ' · ' + photo.license
      open.setAttribute('aria-label', 'Open ' + photo.title + ' by ' + photo.creator)
      open.onclick = () => handlers.open(i)
      pin.setAttribute('aria-pressed', String(pinned))
      pin.title = pinned ? 'Unpin image' : 'Pin image'
      pin.setAttribute('aria-label', pin.title)
      pin.onclick = () => handlers.pin(i)
      node.querySelector('.more').onclick = edit
      node.querySelector('.grip').onclick = edit
      return node
    })
    nodes.forEach((node, i) => {
      const current = grid.children[i]
      if (!current) grid.append(node)
      else if (current !== node) current.replaceWith(node)
    })
    arrange()
  }
  return render
}
