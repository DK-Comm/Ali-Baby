import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS, Feed, isActive, isOpen, mergeFeeds, stopBreast, nextFeedAt, withBottles, predictNext, recommendedMl, rowsForDay, wasteMl,
} from './model'

const feed = (ts: string, ml: number, extra: Partial<Feed> = {}): Feed => ({
  id: ts, ts: new Date(ts).toISOString(), author: 'A', breastMin: 0, bottleMl: ml, preparedMl: null,
  stool: false, urine: false, vitD: false, navel: false, tempC: null, notes: '',
  updatedAt: '2026-01-01T00:00:00.000Z', ...extra,
})

describe('lignes du jour', () => {
  const feeds = [feed('2026-12-10T22:00', 90), feed('2026-12-11T01:10', 80), feed('2026-12-11T03:40', 100)]
  const rows = rowsForDay(feeds, '2026-12-11', 180)
  it('numérote et cumule par journée', () => {
    expect(rows.map((r) => r.no)).toEqual([1, 2])
    expect(rows.map((r) => r.cumulMl)).toEqual([80, 180])
  })
  it('calcule le laps réel, y compris par rapport à la veille', () => {
    expect(rows.map((r) => r.lapsMin)).toEqual([190, 150])
  })
  it('prochain biberon = heure + intervalle paramétrable', () => {
    expect(nextFeedAt(feeds, 180)!.getTime()).toBe(new Date('2026-12-11T06:40').getTime())
    expect(nextFeedAt(feeds, 150)!.getTime()).toBe(new Date('2026-12-11T06:10').getTime())
  })
})

describe('dose recommandée', () => {
  it('suit l’âge', () => {
    const s = { ...DEFAULT_SETTINGS, birthDate: '2026-12-01' }
    expect(recommendedMl(s, new Date('2026-12-03T10:00'))).toBe(180)
    expect(recommendedMl(s, new Date('2026-12-20T10:00'))).toBe(540)
    expect(recommendedMl(s, new Date('2027-01-15T10:00'))).toBe(720)
  })
  it('sans date de naissance : inconnue', () => {
    expect(recommendedMl(DEFAULT_SETTINGS, new Date())).toBeNull()
  })
  it('mode poids : règle d’Appert', () => {
    const s = { ...DEFAULT_SETTINGS, doseMode: 'poids' as const, weightG: 4000 }
    expect(recommendedMl(s, new Date())).toBe(650)
  })
})

describe('prédiction', () => {
  it('retombe sur la dose quand l’historique est insuffisant', () => {
    const s = { ...DEFAULT_SETTINGS, birthDate: '2026-11-01' }
    const p = predictNext([], s, new Date('2026-12-11T10:00'))
    expect(p.basis).toBe('dose')
    expect(p.prepareMl).toBe(90)
  })
  it('privilégie les biberons pris à la même heure', () => {
    const feeds: Feed[] = []
    for (let d = 1; d <= 6; d++) {
      feeds.push(feed(`2026-12-0${d}T03:00`, 60), feed(`2026-12-0${d}T15:00`, 150))
    }
    const night = predictNext(feeds, DEFAULT_SETTINGS, new Date('2026-12-07T03:00'))
    const day = predictNext(feeds, DEFAULT_SETTINGS, new Date('2026-12-07T15:00'))
    expect(night.basis).toBe('historique')
    expect(night.expectedMl).toBeLessThan(day.expectedMl)
    expect(day.prepareMl).toBe(150)
  })
})

describe('gaspillage et fusion', () => {
  it('ne compte que les biberons où le préparé est renseigné', () => {
    const w = wasteMl([feed('2026-12-01T03:00', 60, { preparedMl: 90 }), feed('2026-12-01T06:00', 80)])
    expect(w).toEqual({ wasted: 30, prepared: 90, tracked: 1 })
  })
  it('garde la version la plus récente', () => {
    const a = feed('2026-12-01T03:00', 60)
    const b = { ...a, bottleMl: 90, updatedAt: '2026-02-01T00:00:00.000Z' }
    expect(mergeFeeds({ [a.id]: a }, [b]).merged[a.id].bottleMl).toBe(90)
    expect(mergeFeeds({ [b.id]: b }, [a]).changed).toBe(false)
  })
})

describe('session à plusieurs biberons', () => {
  const f = withBottles(feed('2026-12-01T03:00', 0), [
    { preparedMl: 90, drunkMl: 90 },
    { preparedMl: 30, drunkMl: 20 },
  ])
  it('additionne bu et préparé', () => {
    expect([f.bottleMl, f.preparedMl]).toEqual([110, 120])
    expect(wasteMl([f]).wasted).toBe(10)
  })
  it('une session en cours ne compte ni dans le gaspillage ni dans la prévision', () => {
    const open = withBottles(feed('2026-12-01T06:00', 0), [{ preparedMl: 90, drunkMl: null }])
    expect(isOpen(open)).toBe(true)
    expect(wasteMl([open]).tracked).toBe(0)
  })
})

describe('chrono du sein', () => {
  it('début puis fin : la durée s’ajoute au temps sein', () => {
    const f = { ...feed('2026-12-01T03:00', 0), breastMin: 5, breastStart: new Date('2026-12-01T03:10').toISOString() }
    expect(isActive(f)).toBe(true)
    const done = stopBreast(f, new Date('2026-12-01T03:22:20'))
    expect(done.breastMin).toBe(17)
    expect(isActive(done)).toBe(false)
  })
})
