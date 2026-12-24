import { describe, expect, it } from 'vitest'
import { Diaper, fmtSince, stoolEvents, stoolStats } from './model'
import type { Feed } from '../model'

const t0 = new Date('2026-12-20T00:00:00')
const at = (h: number) => new Date(t0.getTime() + h * 3600000).toISOString()
const d = (h: number, poo = true, pee = false): Diaper => ({ id: `d${h}`, ts: at(h), poo, pee, author: 'D', updatedAt: at(h) })
const feed = (h: number, stool = false): Feed => ({ id: `f${h}`, ts: at(h), author: 'D', breastMin: 0, bottles: [{ preparedMl: 90, drunkMl: 80 }], bottleMl: 80, preparedMl: 90, stool, urine: false, vitD: false, navel: false, tempC: null, notes: '', updatedAt: at(h) })

describe('couches', () => {
  it('fusionne une case de repas et une couche proches', () => {
    expect(stoolEvents([d(10)], [feed(9.6, true), feed(20, true)]).map((e) => e.source)).toEqual(['couche', 'repas'])
  })
  it('écart habituel, délai après une prise, prévision', () => {
    const diapers = [d(1.5), d(25.5), d(49.5), d(61.5), d(85.5)]
    const feeds = [1, 25, 49, 61, 85].map((h) => feed(h))
    const s = stoolStats(diapers, feeds, new Date(at(90)))
    expect(s.count).toBe(5)
    expect(s.typicalH![0]).toBeGreaterThanOrEqual(12)
    expect(Math.round(s.afterIntakeMin!)).toBe(30)
    expect(s.afterIntakeShare).toBe(1)
    expect(s.next![0]).toBeGreaterThan(new Date(at(85.5)).getTime())
    expect(s.reliable).toBe(false)
  })
  it('couches mouillées du jour', () => {
    const s = stoolStats([d(88, false, true), d(89, false, true), d(70, false, true)], [], new Date(at(90)))
    expect(s.wetToday).toBe(2)
  })
  it('format', () => {
    expect(fmtSince(40 * 60000)).toBe('40 min')
    expect(fmtSince(28 * 3600000)).toBe('1 j 4 h')
  })
})

describe('choix multiples', () => {
  it('ajoute, retire, reste compatible avec une valeur simple', async () => {
    const { multiToggle, multiHas, multiText } = await import('./model')
    let v = multiToggle('brun', 'vert')
    expect(v).toBe('brun,vert')
    expect(multiHas(v, 'brun')).toBe(true)
    expect(multiText(v)).toBe('brun + vert')
    v = multiToggle(v, 'brun')
    expect(v).toBe('vert')
    expect(multiToggle(v, 'vert')).toBe(null)
  })
})
