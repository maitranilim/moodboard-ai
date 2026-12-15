# Moodboard AI

Search a feeling. Pin what you like. Shuffle the rest.

I wanted to keep the good parts of a board while trying a completely different
mood. So if I like the light in one photograph and the texture in another, I can
pin both, mix two new searches and keep going.

No account, API key or backend. The whole thing runs in the browser.

## Try it

1. Open **Golden Hour**. Pin the photo you want to keep.
2. Open **Mood mixer**. Try 70% melancholy and 30% golden hour. Both sliders
   add up to 100%. The palette changes as you move them. Apply the mix to
   search for both moods and distribute the results across the free spaces.
3. Drag two images to swap them. On a phone, drag the dotted handle. The three
   dots let you change a frame or move an image with the keyboard. Switch to
   **Grid** for equal squares and back to **Mosaic** to see your custom sizes.
4. Use the eyedropper to pull colours from your pins, or from the entire board
   when nothing is pinned. You can also sample a single image from its menu.
   Click any swatch to copy the hex.
5. **Save** adds the board to **My boards**. Open it later, update it or save
   a copy. The current draft is saved automatically. Undo keeps the last 24
   edits during a session.

Press `/` to search. Use the arrow keys to pick a suggestion. Open any image
for its credits, use ← and → to browse and Esc to close.

## What gets saved

Boards live in local storage in this browser. They keep the layout, pins,
palette settings, image URLs and credits. Clearing site data removes them.
Remote images can disappear. Export a copy if you want to keep one.

A link like `#melancholy+golden%20hour@70` shares the search and ratio.
Your saved boards stay on your device.

**Export** downloads a PNG with numbered credits. For a PDF, choose
**Print / Save as PDF** and select the PDF destination in your browser.
Some image hosts allow display but block pixel access. Sampling skips those
images and reports how many it could read. If a PNG would be incomplete, use
the print option. Check the licence on each source before publishing.

## Where the images come from

Searches go to [Openverse](https://openverse.org),
[the Art Institute of Chicago](https://api.artic.edu/docs/),
[Wikimedia Commons](https://commons.wikimedia.org) and
[The Met](https://metmuseum.github.io/#search-v11). The app searches existing
photographs and artwork. It doesn't generate images.

The resolver knows 183 moods, plus phrases and aliases. It tries your words
first, then the mood's search terms, nearby moods and a broader search. A new
word gets its own repeatable palette. The mixer blends hues along the shorter
arc in OKLCH. Image counts round to whole tiles and depend on available results.

The opening board and local alternatives use 24 photographs from
[Unsplash](https://unsplash.com/license) via [Lorem Picsum](https://picsum.photos).
[The collection](src/collection.js) lists each photographer and source ID.
When an archive falls short, the board tells you how many local images it used.
DM Sans and Newsreader are bundled with their [font licences](assets/fonts).

## Running it

With Node 22 installed, run

```bash
npm ci
npm run dev
```

Open http://localhost:4173. For a static host, copy `index.html`, `src/`,
`styles/` and `assets/` together. There's no build step.

## Checks

```bash
npm run check
npx playwright install chromium
npm run test:browser
```

The first command runs ESLint, Prettier and the unit tests. The browser tests
use local fixtures so an archive outage can't break CI. Set `CHROMIUM_PATH`
to use a system Chromium install. GitHub Actions runs both checks on pull
requests and pushes to main.
