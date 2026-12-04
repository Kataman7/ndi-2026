import { expect, it } from 'vitest'
import {
  ahead, arrivedAt, crosses, explorerStatus, follow, goalName, goalPoint, initialExplorer, remainingPath, stepExplorer,
  type Explorer,
} from './explorer'
import { camp, hazardById, planPath, places, timing } from './mission'

function walk(explorer: Explorer, ms: number) {
  let state = explorer
  for (let t = 0; t < ms; t += timing.tick) state = stepExplorer(state, timing.tick).state
  return state
}

it('walks to a destination along the tracks and arrives', () => {
  const route = planPath(camp, places.dune.at)
  const start = follow(initialExplorer(), route, { place: 'dune' })
  expect(explorerStatus(start, false)).toBe('At Sesriem Campsite')
  expect(explorerStatus(start, true)).toBe('Walking to Elim Dune')
  expect(remainingPath(start)).toEqual(route.points)
  const done = walk(start, route.ms + timing.tick)
  expect(arrivedAt(done)).toBe(true)
  expect(done.at).toEqual(places.dune.at)
  expect(explorerStatus(done, true)).toBe('Arrived at Elim Dune')
})

it('knows when the rest of the walk crosses a hazard', () => {
  const road = follow(initialExplorer(), planPath(camp, places.canyon.at), { place: 'canyon' })
  expect(crosses(road, hazardById.snake)).toBe(true)
  expect(crosses(road, hazardById.rockfall)).toBe(false)
  expect(ahead(road, [hazardById.snake]).hazards).toEqual([hazardById.snake])
  expect(crosses(initialExplorer(), hazardById.snake)).toBe(false)
})

it('walks to any point and waits there', () => {
  const point: [number, number] = [-24.5, 15.84]
  const goal = { point }
  expect(goalName(goal)).toBe('the chosen point')
  expect(goalPoint(goal)).toEqual(point)
  const start = follow(initialExplorer(), planPath(camp, point), goal)
  const { passed } = stepExplorer(start, 500)
  expect(passed.length).toBeGreaterThan(0)
  const there = walk(start, 60_000)
  expect(there.at).toEqual(point)
  expect(arrivedAt(there)).toBe(false)
  expect(explorerStatus(there, true)).toMatch(/^Waiting here/)
})
