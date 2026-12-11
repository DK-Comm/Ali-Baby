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
