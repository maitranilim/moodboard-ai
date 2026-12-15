// Edited selection from Unsplash via Lorem Picsum. Captions describe the scenes.
const studies = [
  [62, 'Morning in the hills', 'Daniel Genser', 'PzPbh-faPgU'],
  [112, 'Wheat in the breeze', 'Zugr', 'kmF_Aq8gkp0'],
  [65, 'Last light', 'Alexander Shustov', '2FrX56QL7P8'],
  [27, 'Above the tide', 'Yoni Kaplan-Nadel', 'iJnZwLBOB1I'],
  [35, 'Sunlit thorns', 'Shane Colella', 'znM0ujn2RUA'],
  [116, 'Cypress avenue', 'Anton Sulsky', 'YcfCXxo7rpc'],
  [129, 'A seat by the water', 'Charlie Foster', 'A88emaZe7d8'],
  [110, 'Light through the trees', 'Kenneth Thewissen', 'D76DklsG-5U'],
  [71, 'After the rain', 'Jon Eckert', 'IoIbdFdGCnQ'],
  [108, 'Palms at dusk', 'Florian Klauer', 't1mqA3V3-7g'],
  [132, 'The long way home', 'Peter Besser', 'gq4kE8KRP8c'],
  [42, 'Table for two', 'Luke Chesser', 'KR2mdHJ5qMg'],
  [14, 'Sea mist', 'Paul Jarvis', 'IQ1kOQTJrOQ'],
  [128, 'Lake at twilight', 'Matteo Minelli', 'hlnucYOsL-c'],
  [38, 'Silver lining', 'Allyson Souza', 'JabLtzJl8bc'],
  [11, 'River bend', 'Paul Jarvis', 'Cm7oKel-X2Q'],
  [83, 'Pines at dusk', 'Julie Geiger', 'dYshDcTI1Js'],
  [124, 'Adrift', 'Anton Sulsky', 'fj0tFloTPGQ'],
  [114, 'Rain clouds', 'Brian Gonzalez', 'llYg8Ni43fc'],
  [77, 'The jetty', 'May Pamintuan', 'j9nfqTi5T5o'],
  [29, 'High peaks', 'Go Wild', 'V0yAek6BgGk'],
  [22, 'Crossing', 'Alejandro Escamilla', 'du_OrQAA4r0'],
  [37, 'Flowers by the sea', 'Austin Neill', 'erTjj730fMk'],
  [12, 'Low tide', 'Paul Jarvis', 'I_9ILwtsl_k'],
]

export const collection = studies.map(([id, title, creator, slug]) => ({
  id: 'study:' + id,
  title,
  creator,
  alt: title,
  provider: 'Unsplash',
  src: 'assets/' + id + '.jpg',
  sourceUrl: 'https://unsplash.com/photos/' + slug,
  license: 'Unsplash Licence',
  licenseUrl: 'https://unsplash.com/license',
}))

// Rotate each half independently so even a small mix gets two distinct pools.
export function alternatives(resolution, page) {
  const offset = [...resolution.query].reduce((s, c) => s + c.charCodeAt(0), page * 5) % 12
  const warm = resolution.mood.traits.warmth >= 0
  const first = warm ? 0 : 12
  return collection.map((_, i) => ({
    ...collection[((first + (i >= 12 ? 12 : 0)) % 24) + ((offset + i) % 12)],
    approximate: true,
  }))
}
