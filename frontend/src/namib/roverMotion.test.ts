import { expect, it } from 'vitest'
import { camp, canyon, dune } from './mission'
import { distanceMeters, roverMoving, roverPosition, waypointOrder, type RoverOrder } from './roverMotion'

it('moves towards a waypoint and stays at the exact target on arrival', () => {
  const order = waypointOrder(camp, canyon, 0)
  expect(roverPosition(order, camp, 0)).toEqual(camp)
  expect(distanceMeters(roverPosition(order, camp, 1000), canyon)).toBeLessThan(distanceMeters(camp, canyon))
  expect(roverPosition(order, camp, 18000)).toEqual(canyon)
  expect(roverMoving(order, 18000)).toBe(false)
})

it('patrols around the current explorer, then stays where it stops', () => {
  const order: RoverOrder = { kind: 'patrol', from: canyon, started: 100, radius: 100 }
  expect(roverPosition(order, camp, 100)).toEqual(canyon)
  const firstPosition = roverPosition(order, camp, 1900)
  const nextPosition = roverPosition(order, dune, 2600)
  expect(distanceMeters(firstPosition, camp)).toBeCloseTo(100, 1)
  expect(distanceMeters(nextPosition, dune)).toBeCloseTo(100, 1)
  expect(roverMoving(order, 2600)).toBe(true)
  expect(roverPosition({ kind: 'stopped', position: nextPosition }, camp, 4000)).toEqual(nextPosition)
})
