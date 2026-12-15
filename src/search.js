import { MOOD_BY_ID, MOOD_IDS, FEATURED_MOODS } from './moods.js'
import { ALIASES } from './aliases.js'
import { nearestMoods, normalise } from './mood-resolver.js'
import { buildPalette } from './palette.js'
import { loadRecent } from './storage.js'

export function setupSearch(search) {
  const $ = (id) => document.getElementById(id)
  const el = {
    input: $('moodInput'),
    form: $('moodForm'),
    clear: $('clearBtn'),
    suggestions: $('moodSuggestions'),
  }
  const state = { activeSuggestion: -1, suggestionItems: [] }
  function moodDot(id) {
    const mood = MOOD_BY_ID.get(id)
    return mood ? buildPalette(mood)['--accent'] : 'var(--text-muted)'
  }
  function suggestFor(raw) {
    const query = normalise(raw)
    if (!query) {
      const recent = loadRecent()
      return [...new Set([...recent, ...FEATURED_MOODS])]
        .slice(0, 7)
        .map((id) => ({ id, note: recent.includes(id) ? 'recent' : 'suggested' }))
    }

    const seen = new Set()
    const out = []

    const push = (id, note) => {
      if (!id || seen.has(id) || !MOOD_BY_ID.has(id)) return
      seen.add(id)
      out.push({ id, note })
    }

    const prefixes = MOOD_IDS.filter((id) => id.startsWith(query)).sort((a, b) => a.length - b.length)
    for (const id of prefixes) {
      push(id, 'mood')
      if (out.length >= 8) break
    }

    if (out.length < 8) {
      for (const [alias, id] of Object.entries(ALIASES)) {
        if (alias.startsWith(query)) push(id, alias)
        if (out.length >= 8) break
      }
    }

    if (out.length < 5) {
      for (const { id, score } of nearestMoods(query, { limit: 6 })) {
        if (score > 0.45) push(id, 'closest')
      }
    }

    return out.slice(0, 8)
  }

  function closeSuggestions() {
    el.suggestions.hidden = true
    el.suggestions.replaceChildren()
    el.input.setAttribute('aria-expanded', 'false')
    el.input.removeAttribute('aria-activedescendant')
    state.activeSuggestion = -1
    state.suggestionItems = []
  }

  function highlightSuggestion(next) {
    const items = state.suggestionItems
    if (!items.length) return

    state.activeSuggestion = (next + items.length) % items.length
    items.forEach((item, index) => {
      const active = index === state.activeSuggestion
      item.setAttribute('aria-selected', String(active))
      if (active) {
        el.input.setAttribute('aria-activedescendant', item.id)
        item.scrollIntoView({ block: 'nearest' })
      }
    })
  }

  function openSuggestions(raw) {
    const matches = suggestFor(raw)
    if (!matches.length) return closeSuggestions()

    const items = matches.map(({ id, note }, index) => {
      const item = document.createElement('li')
      item.className = 'suggestion'
      item.id = `suggestion-${index}`
      item.setAttribute('role', 'option')
      item.dataset.mood = id
      item.setAttribute('aria-selected', 'false')

      const dot = document.createElement('span')
      dot.className = 'suggestion__dot'
      dot.style.background = moodDot(id)

      const name = document.createElement('span')
      name.className = 'suggestion__name'
      name.textContent = id

      const meta = document.createElement('span')
      meta.className = 'suggestion__meta'
      meta.textContent = note === 'mood' ? '' : note

      item.append(dot, name, meta)
      return item
    })

    state.suggestionItems = items
    state.activeSuggestion = -1
    el.suggestions.replaceChildren(...items)
    el.suggestions.hidden = false
    el.input.setAttribute('aria-expanded', 'true')
    el.input.removeAttribute('aria-activedescendant')
  }

  el.form.addEventListener('submit', (event) => {
    event.preventDefault()
    closeSuggestions()
    search(el.input.value)
    el.input.blur()
  })

  el.input.addEventListener('input', () => {
    el.clear.hidden = !el.input.value
    openSuggestions(el.input.value)
  })

  el.input.addEventListener('keydown', (event) => {
    if (el.suggestions.hidden) {
      if (event.key === 'ArrowDown') openSuggestions(el.input.value)
      return
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        highlightSuggestion(state.activeSuggestion + 1)
        break
      case 'ArrowUp':
        event.preventDefault()
        highlightSuggestion(state.activeSuggestion - 1)
        break
      case 'Enter': {
        const active = state.suggestionItems[state.activeSuggestion]
        if (!active) return // let the form submit with the raw text
        event.preventDefault()
        el.input.value = active.dataset.mood
        el.clear.hidden = false
        closeSuggestions()
        search(active.dataset.mood)
        el.input.blur()
        break
      }
      case 'Escape':
        // A search input clears itself on Escape; here Escape only dismisses the
        // list, so the visitor does not lose what they typed.
        event.preventDefault()
        closeSuggestions()
        break
      case 'Tab':
        closeSuggestions()
        break
      default:
        break
    }
  })

  el.suggestions.addEventListener('mousedown', (event) => {
    // mousedown, not click: blur would close the list before click fires.
    const item = event.target.closest('.suggestion')
    if (!item) return
    event.preventDefault()
    el.input.value = item.dataset.mood
    el.clear.hidden = false
    closeSuggestions()
    search(item.dataset.mood)
    el.input.blur()
  })

  el.input.addEventListener('blur', () => {
    // Let a pending mousedown on the list win the race.
    setTimeout(closeSuggestions, 120)
  })

  el.clear.addEventListener('click', () => {
    el.input.value = ''
    el.clear.hidden = true
    closeSuggestions()
    el.input.focus()
  })

  // "/" focuses the field, the way search-first products behave.
  document.addEventListener('keydown', (event) => {
    if (document.querySelector('dialog[open]')) return
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return

    const tag = document.activeElement?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return

    event.preventDefault()
    el.input.focus()
    el.input.select()
  })
  el.input.addEventListener('focus', () => openSuggestions(el.input.value))
}
