import { describe, expect, it } from 'vitest'
import { growthTable, liveMeasures, Measure, METRICS, series, snap, trend } from './model'

const m = (date: string, w: number | null, h: number | null = null, c: number | null = null): Measure => ({
  id: date, date, weightG: w, heightCm: h, headCm: c, author: 'A', updatedAt: date,
})

describe('silo poids', () => {
  const all = liveMeasures({ a: m('2026-12-01', 3300, 50, 35), b: m('2026-12-08', 3510), c: m('2026-12-05', null, 51) })
  it('une série par mesure, dans l’ordre des dates', () => {
    expect(series(all, 'weightG').map((p) => p.value)).toEqual([3300, 3510])
    expect(series(all, 'heightCm').map((p) => p.date)).toEqual(['2026-12-01', '2026-12-05'])
  })
  it('prise de poids par jour depuis la mesure précédente', () => {
    const t = trend(series(all, 'weightG'))!
    expect([t.delta, t.days, t.perDay]).toEqual([210, 7, 30])
    expect(trend(series(all, 'headCm'))!.delta).toBeNull()
  })
  it('poids au millième, écart en grammes', () => {
    expect(METRICS[0].fmt(3520)).toBe('3,520 kg')
    expect(METRICS[0].fmtDelta(230)).toBe('230 g')
  })
  it('crans : 5 g, 0,5 cm, 0,1 cm, bornés', () => {
    expect(snap(METRICS[0], 3456)).toBe(3455)
    expect(snap(METRICS[1], 50.3)).toBe(50.5)
    expect(snap(METRICS[2], 35.04)).toBe(35)
    expect(snap(METRICS[0], 5)).toBe(1000)
  })
  it('tableau pour le tableur', () => {
    const t = growthTable(all, '2026-11-30')
    expect(t.rows[2]).toEqual(['2026-12-08', 8, 3510, 30, '', '', 'A'])
  })
})

import { lmsAt, percentileOf, valueAt, WHO, zScore } from './who'
describe('courbes OMS', () => {
  it('médianes publiées : garçon 3,3 kg à la naissance, 4,5 kg à 1 mois ; fille 49,1 cm', () => {
    expect(valueAt(WHO.weightG.M, 0, 0)).toBeCloseTo(3.3464, 4)
    expect(valueAt(WHO.weightG.M, 30.4375, 0)!).toBeGreaterThan(4.4)
    expect(valueAt(WHO.weightG.M, 30.4375, 0)!).toBeLessThan(4.55)
    expect(valueAt(WHO.heightCm.F, 0, 0)).toBeCloseTo(49.1477, 4)
    expect(valueAt(WHO.headCm.M, 91, 0)).toBeCloseTo(40.5008, 3)
  })
  it('−2 et +2 écarts-types retombent sur les valeurs OMS (garçon, naissance : 2,5 et 4,4 kg)', () => {
    expect(valueAt(WHO.weightG.M, 0, -2)!).toBeCloseTo(2.5, 1)
    expect(valueAt(WHO.weightG.M, 0, 2)!).toBeCloseTo(4.4, 1)
  })
  it('écart réduit et percentile sont cohérents', () => {
    const v = valueAt(WHO.weightG.F, 45, 1.03643)!
    expect(zScore(WHO.weightG.F, 45, v)).toBeCloseTo(1.03643, 4)
    expect(percentileOf(0)).toBeCloseTo(50, 3)
    expect(percentileOf(1.03643)).toBeCloseTo(85, 1)
    expect(percentileOf(-1.88079)).toBeCloseTo(3, 1)
  })
  it('hors de la plage 0–24 mois : pas de référence', () => {
    expect(lmsAt(WHO.weightG.M, 800)).toBeNull()
    expect(lmsAt(WHO.weightG.M, -1)).toBeNull()
  })
})
