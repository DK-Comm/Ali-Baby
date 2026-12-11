import { describe, expect, it } from 'vitest'
import { planNotifications } from './alarm'

const feedAt = new Date('2026-12-11T17:00:00')
const now = new Date('2026-12-11T14:00:00')

describe('rappels du prochain biberon', () => {
  it('4 rappels : 15, 10, 5 min avant puis à l’heure', () => {
    const p = planNotifications(feedAt, 10, true, 'Ali', now)
    expect(p.map((n) => n.offset)).toEqual([15, 10, 5, 0])
    expect(p.map((n) => n.at.toTimeString().slice(0, 5))).toEqual(['16:45', '16:50', '16:55', '17:00'])
    expect(p[1].body).toContain('préparer') // l'avance de 10 min est fusionnée avec le rappel de 10 min
    expect(p[3].title).toBe('C’est l’heure du biberon de Ali')
  })
  it('une avance différente ajoute sa propre notification', () => {
    expect(planNotifications(feedAt, 20, true, '', now).map((n) => n.offset)).toEqual([20, 15, 10, 5, 0])
  })
  it('rappels coupés : seule l’alarme de préparation reste', () => {
    expect(planNotifications(feedAt, 10, false, '', now).map((n) => n.offset)).toEqual([10])
  })
  it('les rappels déjà passés ne sont pas programmés', () => {
    expect(planNotifications(feedAt, 10, true, '', new Date('2026-12-11T16:52:00')).map((n) => n.offset)).toEqual([5, 0])
  })
})
