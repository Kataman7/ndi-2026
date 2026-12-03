import { expect, it } from 'vitest'
import { actorPositions, camp, observation, routeProgress, routes, timing } from './mission'

it('runs each route from camp to its destination', () => {
  for (const route of ['access-road', 'gravel-track', 'dune-trail'] as const) {
    expect(actorPositions(route, 0, false).explorer).toEqual(camp)
    expect(actorPositions(route, timing.arrival, false).explorer).toEqual(routes[route].points.at(-1))
    expect(routeProgress(route, timing.arrival).remaining).toEqual([])
  }
})

it('keeps the explorer in place when switching routes at the scout alert', () => {
  const current = actorPositions('access-road', timing.observation, true)
  const alternate = actorPositions('gravel-track', timing.observation, true)

  expect(alternate.explorer).toEqual(current.explorer)
  expect(alternate.CH2019).toEqual(observation.position)
  expect(current.CH2019).not.toEqual(current.explorer)
  expect(routeProgress('access-road', timing.observation).traveled).toEqual(
    routeProgress('gravel-track', timing.observation).traveled,
  )
  expect(routeProgress('gravel-track', timing.observation).remaining[0]).toEqual(current.explorer)
})

it('covers similar distance in equal time on short and long segments', () => {
  function distanceBetween(start: number, end: number) {
    const [lat, lng] = actorPositions('dune-trail', start, false).explorer
    const [nextLat, nextLng] = actorPositions('dune-trail', end, false).explorer
    return Math.hypot(nextLat - lat, (nextLng - lng) * Math.cos(lat * Math.PI / 180))
  }
  const shortSegment = distanceBetween(0, 800)
  const longSegment = distanceBetween(4000, 4800)
  expect(longSegment / shortSegment).toBeCloseTo(1, 3)
})

it('holds the scout at the observation as the explorer continues', () => {
  const atReport = actorPositions('access-road', timing.observation, true)
  const later = actorPositions('gravel-track', 9000, true)
  expect(later.CH2019).toEqual(atReport.CH2019)
  expect(later.explorer).not.toEqual(atReport.explorer)
  expect(later.QrX16).not.toEqual(later.explorer)
})

it('starts the robots apart and records two deliveries of one observation', () => {
  const positions = actorPositions('access-road', 0, false)
  expect(positions.CH2019).not.toEqual(positions.QrX16)
  expect(positions.QrX16).not.toEqual(positions.explorer)
  expect(new Set(observation.receipts.map((receipt) => receipt.id)).size).toBe(2)
  expect(new Set(observation.receipts.map((receipt) => receipt.observationId)).size).toBe(1)
})
