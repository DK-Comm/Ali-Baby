import { describe, expect, it } from 'vitest'
import { buildBook, makeSearcher, parseIndex, RawItem, search, snippetOf, stem } from './engine'

// Petit livre fictif : 2 colonnes de texte, numéro imprimé en bas, onglet de chapitre pivoté, une page d'index.
const page = (n: number, title: string, left: string[], right: string[] = []): { items: RawItem[] } => ({
  items: [
    [String(n), 20, 18, 9, 0],
    ['Chapitre test', 30, 150, 13.5, 1],
    [title, 54, 321, 18, 0],
    ...left.map((s, i): RawItem => [s, 54, 291 - i * 12, 10, 0]),
    ...right.map((s, i): RawItem => [s, 303, 321 - i * 12, 10, 0]),
  ],
})
const indexPage = (): { items: RawItem[] } => {
  const L: [string, number][] = [
    ['Coliques', 60], ['– Bébé, 3, 4', 67.2], ['– Parent, 5', 67.2], ['Motrin (voir ibuprofène)', 60], ['Ibuprofène, 5', 60],
    ['Selles du', 60], ['nouveau-né, 4', 67.2],
  ]
  const R: [string, number][] = [['Sommeil, 3', 224], ['– Nuit, 5', 231.2]]
  const items: RawItem[] = [['In', 36, 146, 25, 1], ['D', 36, 172, 25, 1], ['ex', 36, 191, 25, 1]]
  L.forEach(([s, x], i) => items.push([s, x, 320 - i * 12, 10, 0]))
  R.forEach(([s, x], i) => items.push([s, x, 320 - i * 12, 10, 0]))
  // marges répétées pour que les colonnes soient reconnues
  for (let k = 0; k < 3; k++) items.push([`Rempli${k}, 9`, 60, 200 - k * 12, 10, 0], [`Autre${k}, 9`, 224, 200 - k * 12, 10, 0])
  return { items }
}
const raw = [
  { items: [['Couverture', 100, 200, 30, 0] as RawItem] },
  { items: [['Avant-propos', 54, 321, 18, 0] as RawItem] },
  page(1, 'Bienvenue', ['Ce guide accompagne les parents.', 'Bonne lecture.', 'Encore une ligne.']),
  page(2, 'Pleurs', ['Tous les bébés pleurent.', 'Les pleurs du soir sont fréquents.', 'Calmez votre bébé.'], ['Consultez si la fièvre persiste.', 'Autre texte.', 'Fin.']),
  page(3, 'Coliques', ['Les coliques touchent beaucoup de bébés.', 'Les pleurs intenses durent des heures.', 'Bercez-le.'], ['Le sommeil peut être perturbé.', 'Un.', 'Deux.']),
  page(4, 'Selles', ['Les selles du nouveau-né changent.', 'Couleur jaune ou verte.', 'Normal.']),
  page(5, 'Médicaments', ['L’ibuprofène soulage la douleur.', 'Demandez au pharmacien.', 'Dose selon le poids.']),
  indexPage(),
]

describe('guide', () => {
  const book = buildBook(raw, 'Test')
  it('numéros imprimés, titres, chapitres et colonnes', () => {
    expect(book.offset).toBe(2)
    expect(book.pages[3]).toMatchObject({ n: 2, title: 'Pleurs', chapter: 'Chapitre test' })
    // la colonne de droite vient après la colonne de gauche
    expect(book.pages[3].text.indexOf('Calmez')).toBeLessThan(book.pages[3].text.indexOf('fièvre'))
  })
  it('lit l’index : sous-entrées, renvois, lignes coupées, colonnes', () => {
    const idx = parseIndex(raw)
    expect(idx.find((e) => e.term === 'Coliques')).toMatchObject({ subs: [{ label: 'Bébé', pages: [3, 4] }, { label: 'Parent', pages: [5] }] })
    expect(idx.find((e) => e.term === 'Motrin')?.see).toEqual(['ibuprofène'])
    expect(idx.find((e) => e.term === 'Selles du nouveau-né')?.pages).toEqual([4])
    expect(idx.find((e) => e.term === 'Sommeil')).toMatchObject({ pages: [3], subs: [{ label: 'Nuit', pages: [5] }] })
  })
  it('racines : pluriels, formes proches, mots courts exacts', () => {
    expect(stem('régurgite')).toBe(stem('régurgitations'))
    expect(stem('rot')).toBe('rot')
  })
  it('recherche : index en premier, synonymes, pages citées par l’index', () => {
    const S = makeSearcher(book)
    const r = search(S, 'il pleure le soir')
    expect(r.extra).toContain('coliques')
    expect(r.index[0].entry.term).toBe('Coliques')
    expect(r.hits[0].n).toBeGreaterThanOrEqual(2)
    expect(r.hits.some((h) => h.n === 3 && h.fromIndex)).toBe(true)
    const m = search(S, 'Motrin')
    expect(m.extra).toContain('ibuprofene')
    expect(m.hits[0].n).toBe(5)
  })
  it('extrait autour des mots trouvés', () => {
    expect(snippetOf('a '.repeat(200) + 'les coliques du soir ' + 'b '.repeat(200), ['coliqu'])).toContain('coliques du soir')
  })
})

describe('guide · mots courts', () => {
  it('selle trouve « selles », rot ne trouve pas « rotavirus »', () => {
    const b = buildBook(
      [
        { items: [['x', 1, 1, 9, 0] as RawItem] },
        { items: [['x', 1, 1, 9, 0] as RawItem] },
        page(1, 'Couches', ['Les selles changent de couleur.', 'a', 'b']),
        page(2, 'Vaccins', ['Le rotavirus se transmet.', 'a', 'b']),
        page(3, 'Boire', ['Faire faire son rot.', 'a', 'b']),
      ],
      'T',
    )
    const S = makeSearcher(b)
    expect(search(S, 'selle').hits.map((h) => h.n)).toEqual([1])
    expect(search(S, 'rot').hits.map((h) => h.n)).toEqual([3])
  })
})
