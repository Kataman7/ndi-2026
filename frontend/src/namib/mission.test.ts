import { expect, it } from 'vitest'
import {
  camp, coverage, describe, destinationIds, distanceToPath, edges, hazardById, hazards, metresBetween, minutes,
  planPath, places, pointAlongPath, pointBack, roverPosition, routeOptions, snap, summary,
} from './mission'

const canyon = places.canyon.at

it('links every destination to the camp through the track network', () => {
  for (const id of destinationIds) {
    const path = planPath(camp, places[id].at)
    expect(path.points[0]).toEqual(camp)
    expect(path.points.at(-1)).toEqual(places[id].at)
    expect(path.names).not.toContain('Off-track')
    expect(path.ms).toBeGreaterThan(0)
  }
  expect(edges.every((edge) => edge.length > 100)).toBe(true)
  expect(hazards).toHaveLength(6)
})

it('takes the road by default and goes round a known hazard', () => {
  const direct = planPath(camp, canyon)
  expect(summary(direct)).toBe('Main access road')
  expect(direct.hazards).toEqual([])

  const known = [hazardById.snake]
  const safe = planPath(camp, canyon, { known })
  expect(summary(safe)).toBe('Gravel track')
  expect(safe.hazards).toEqual([])
  expect(describe(camp, direct.waypoints, known).hazards).toEqual([hazardById.snake])
})

it('offers different alternatives, safest first', () => {
  const options = routeOptions(camp, canyon, [hazardById.snake])
  expect(options.map(summary)).toEqual(['Gravel track', 'Main access road → Wash crossing → Gravel track', expect.any(String)])
  expect(new Set(options.map(summary)).size).toBe(options.length)
  expect(minutes(options[0].ms)).toBeGreaterThan(0)
})

it('still finds a way when every route passes a hazard, and says so', () => {
  const known = [hazardById.rockfall, hazardById['flash-flood']]
  const path = planPath(camp, places.riverbed.at, { known })
  expect(path.points.at(-1)).toEqual(places.riverbed.at)
  expect(path.hazards.length).toBeGreaterThan(0)
})

it('walks off-track to a point away from the tracks', () => {
  const point: [number, number] = [-24.5, 15.84]
  expect(snap(point).gap).toBeGreaterThan(200)
  const path = planPath(camp, point)
  expect(path.names.at(-1)).toBe('Off-track')
  expect(path.points.at(-1)).toEqual(point)
  const fromOff = planPath(point, camp)
  expect(fromOff.names[0]).toBe('Off-track')
  expect(summary(describe(camp, [], []))).toBe('Direct')
})

it('measures paths, coverage and the support rover position', () => {
  const road = planPath(camp, canyon).points
  expect(distanceToPath(hazardById.snake.at, road)).toBeLessThan(1)
  expect(distanceToPath(camp, [camp])).toBe(0)
  expect(coverage(road, [road])).toBe(1)
  expect(coverage(road, [])).toBe(0)
  expect(coverage([camp], [])).toBe(1)
  expect(pointAlongPath(road, 1e9)).toEqual(canyon)
  expect(roverPosition([camp], 0)).not.toEqual(camp)
  expect(metresBetween(roverPosition(road, 10_000), canyon)).toBeCloseTo(400, 0)
  expect(pointBack([camp], 400)).toEqual(camp)
  expect(pointBack([camp, camp], 400)).toEqual(camp)
})
