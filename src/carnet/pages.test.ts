import { describe, expect, it } from 'vitest'
import { PAGES, pageOfPrinted, paperDate, SCHEDULE, vaxKey, visitDate, visitStatus } from './pages'

const cell = (v: string, at = '2026-12-24T10:00:00Z') => ({ v, at, by: 'David' })

describe('carnet', () => {
  it('36 pages, numéros imprimés 1 à 32 dans l’ordre', () => {
    expect(PAGES).toHaveLength(36)
    const ns = PAGES.map((p) => p.n).filter((n): n is number => n != null)
    expect(ns).toEqual(Array.from({ length: 32 }, (_, i) => i + 1))
    expect(PAGES[pageOfPrinted(8)].kind).toBe('vax')
  })
  it('date de visite à N mois, fin de mois bornée', () => {
    expect(visitDate('2026-11-27', 2)).toBe('2027-01-27')
    expect(visitDate('2026-12-31', 2)).toBe('2027-02-28')
    expect(paperDate('2027-01-27')).toBe('2027/01/27')
  })
  it('une dose compte quand sa date est notée', () => {
    const before = visitStatus({})
    const v2 = before.findIndex((x) => x.visit.m === 2)
    expect(before[v2].done.every((d) => !d)).toBe(true)
    const after = visitStatus({ [vaxKey('dcat', 0, 'date')]: cell('2027-01-27') })
    expect(after[v2].done[SCHEDULE[v2].items.findIndex((it) => it.sec === 'dcat')]).toBe(true)
  })
})
