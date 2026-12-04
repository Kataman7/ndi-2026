import { expect, it } from 'vitest'
import { hazardById, metresBetween, planPath, places, timing } from './mission'
import {
  activity, cameraRange, driveTo, initialScout, joinFrom, known, scanHold, scanRoute, scoutHome, scoutStatus,
  setMode, stepScout, stop, type ScoutState,
} from './scout'

function run(state: ScoutState, ms: number) {
  let current = state
  const spotted: string[] = []
  for (let t = 0; t < ms; t += timing.tick) {
    const result = stepScout(current, timing.tick)
    current = result.state
    spotted.push(...result.spotted.map((hazard) => hazard.id))
  }
  return { state: current, spotted }
}

it('waits at the junction until it has something to do', () => {
  const scout = initialScout()
  expect(activity(scout)).toBe('idle')
  expect(scoutStatus(scout)).toBe('Standing by')
  expect(stepScout(scout, 500).state.at).toEqual(scoutHome)
})

it('scans a route, spots the hazard within camera range and pauses on it', () => {
  const road = planPath(scoutHome, places.canyon.at)
  const scout = scanRoute(initialScout(), road, 'the path to Sesriem Canyon', 'escort:1')
  expect(scoutStatus(scout)).toBe('Scanning the path to Sesriem Canyon')
  const { state, spotted } = run(scout, 2600)
  expect(spotted).toEqual(['snake'])
  expect(activity(state)).toBe('holding')
  expect(scoutStatus(state)).toBe('Analysing a sighting…')
  expect(metresBetween(state.at, hazardById.snake.at)).toBeLessThanOrEqual(cameraRange)
  expect(known(state)).toEqual([hazardById.snake])

  // After the look it carries on with the plan and does not report the snake twice.
  const later = run(state, scanHold + 12_000)
  expect(later.spotted).not.toContain('snake')
  expect(later.state.trail.flat().length).toBeGreaterThan(10)
})

it('drives to the start of a route before scanning it', () => {
  const scout = scanRoute(initialScout(), planPath(places.camp.at, places.dune.at), 'the way to Elim Dune')
  expect(activity(scout)).toBe('moving')
  expect(scoutStatus(scout)).toBe('Driving to scan the way to Elim Dune')
  const { state } = run(scout, 20_000)
  expect(state.at).toEqual(places.dune.at)
  expect(activity(state)).toBe('idle')
})

it('can be sent anywhere, stopped and switched between modes', () => {
  const point: [number, number] = [-24.5, 15.84]
  const sent = driveTo(initialScout('manual'), point)
  expect(activity(sent)).toBe('scanning')
  expect(stop(sent).path).toEqual([])
  const auto = setMode(sent, 'auto')
  expect(auto.mode).toBe('auto')
  expect(auto.path).toEqual([])
  expect(joinFrom(initialScout(), [places.camp.at, scoutHome, places.canyon.at])).toBe(1)
})
