import { describe, expect, it } from 'vitest'
import { camp, routes } from '../../../namib/mission'
import { ROUTES, SITES, toModel } from './geo'
import { CANYON, ELIM, heightAt, land, PAN } from './land'
import { course, direction, discElevation, hexToRgb, lightElevation } from './sky'
import { grid } from './stage'

describe('the model shares the map of the mission', () => {
  it('puts the camp at the origin, in kilometres', () => {
    expect(toModel(camp)).toEqual([0, 0])
    expect(SITES.camp).toEqual([0, 0])
  })

  it('finds Elim Dune 1.5 km to the west and the canyon 3.5 km to the south', () => {
    expect(SITES.dune[0]).toBeCloseTo(-1.49, 1)
    expect(SITES.dune[1]).toBeCloseTo(-0.23, 1) // a little to the north
    expect(SITES.canyon[0]).toBeCloseTo(0.49, 1)
    expect(SITES.canyon[1]).toBeCloseTo(3.5, 1)
  })

  it('keeps the three routes of the map, from the camp to their destination', () => {
    expect(Object.keys(ROUTES).sort()).toEqual(Object.keys(routes).sort())
    for (const points of Object.values(ROUTES)) expect(points[0]).toEqual([0, 0])
    expect(ROUTES['dune-trail'].at(-1)).toEqual(SITES.dune)
    expect(ROUTES['access-road'].at(-1)).toEqual(SITES.canyon)
    expect(ROUTES['gravel-track'].at(-1)).toEqual(SITES.canyon)
  })
})

describe('the relief', () => {
  it('is flat where the camp stands', () => {
    for (const [x, z] of [[0, 0], [0.04, 0], [0, -0.05], [-0.03, 0.03]]) expect(Math.abs(heightAt(x, z))).toBeLessThan(0.001)
  })

  it('raises Elim Dune where the map puts it, above everything around', () => {
    const summit = heightAt(ELIM[0], ELIM[1])
    expect(summit).toBeGreaterThan(0.4)
    for (let a = 0; a < 12; a++) {
      const x = ELIM[0] + 0.7 * Math.cos(a)
      const z = ELIM[1] + 0.7 * Math.sin(a)
      expect(heightAt(x, z)).toBeLessThan(summit)
    }
    expect(land(ELIM[0], ELIM[1])[1]).toBe(1)
  })

  it('cuts the canyon below the plain', () => {
    expect(heightAt(CANYON[0], CANYON[1])).toBeLessThan(-0.08)
    expect(heightAt(CANYON[0], CANYON[1] - 0.5)).toBeGreaterThan(-0.03)
  })

  it('keeps the plain and the clay pan free of dunes, and the sand sea full of them', () => {
    expect(land(0.5, 1.5)[1]).toBeLessThan(0.01)
    expect(land(PAN.x, PAN.z)[1]).toBeLessThan(0.2)
    let crest = 0
    for (let x = -7; x < -4; x += 0.1) for (let z = 0; z < 3; z += 0.1) crest = Math.max(crest, land(x, z)[0])
    expect(crest).toBeGreaterThan(0.25)
  })

  it('has no cliff: two points a metre apart are never far in height', () => {
    for (let i = 0; i < 400; i++) {
      const x = -6 + (i % 20) * 0.45
      const z = -2 + Math.floor(i / 20) * 0.35
      expect(Math.abs(heightAt(x + 0.001, z) - heightAt(x, z))).toBeLessThan(0.004)
      expect(Math.abs(heightAt(x, z + 0.001) - heightAt(x, z))).toBeLessThan(0.004)
    }
    // across the line west of Elim where the angle around the dune wraps
    expect(Math.abs(heightAt(ELIM[0] - 0.3, ELIM[1] + 0.0005) - heightAt(ELIM[0] - 0.3, ELIM[1] - 0.0005))).toBeLessThan(0.002)
  })
})

describe('the sun, the moon and their light', () => {
  it('follows the sun from 6 h to 19 h, the moon at night', () => {
    expect(course(6)).toEqual({ body: 'soleil', along: 0, climb: 0 })
    expect(course(12.5)).toMatchObject({ body: 'soleil', along: 0.5, climb: 1 })
    expect(course(23).body).toBe('lune')
    expect(course(-1)).toEqual(course(23))
    for (const h of [0, 3, 5.9, 9, 18.9, 19, 22]) {
      const { along, climb } = course(h)
      expect(along).toBeGreaterThanOrEqual(0)
      expect(along).toBeLessThanOrEqual(1)
      expect(climb).toBeGreaterThanOrEqual(0)
    }
  })

  it('points in a direction of length one', () => {
    for (const [b, e] of [[0, 0], [1.2, 0.3], [-2, 0.9]]) expect(Math.hypot(...direction(b, e))).toBeCloseTo(1, 6)
    expect(direction(0, Math.PI / 2)[1]).toBeCloseTo(1, 6)
  })

  it('keeps the disc low enough to grab while its light climbs high', () => {
    expect(discElevation(0)).toBeLessThan(0) // it rises from behind the dunes
    expect(discElevation(1)).toBeLessThan(lightElevation(1) / 3)
    expect(lightElevation(0)).toBeGreaterThan(0)
  })

  it('reads the colours of the palette', () => {
    expect(hexToRgb('#ff8000')).toEqual([1, 128 / 255, 0])
  })
})

describe('the mesh of the ground', () => {
  it('is a grid of triangles, finer in the middle', () => {
    const { position, cell, index } = grid(8)
    expect(position).toHaveLength(81 * 2)
    expect(cell).toHaveLength(81)
    expect(index).toHaveLength(8 * 8 * 6)
    expect(Math.max(...index)).toBe(80)
    expect(Math.min(...cell)).toBeGreaterThan(0)
    expect(cell[40]).toBeLessThan(cell[0]) // the centre is finer than the corner
  })
})
