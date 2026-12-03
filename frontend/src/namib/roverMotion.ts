import { interpolate, type Coordinate } from './mission'

export type RoverOrder =
  | { kind: 'waypoint'; from: Coordinate; target: Coordinate; started: number; duration: number }
  | { kind: 'patrol'; from: Coordinate; radius: number; started: number }
  | { kind: 'stopped'; position: Coordinate }

const metersPerDegree = 111_195
const patrolApproach = 1600
const patrolLap = 7000

export function distanceMeters(a: Coordinate, b: Coordinate) {
  const longitudeScale = Math.cos((a[0] + b[0]) * Math.PI / 360)
  return Math.hypot(a[0] - b[0], (a[1] - b[1]) * longitudeScale) * metersPerDegree
}

export function waypointOrder(from: Coordinate, target: Coordinate, started: number): RoverOrder {
  return { kind: 'waypoint', from, target, started, duration: Math.min(18000, Math.max(1800, distanceMeters(from, target) * 4)) }
}

export function roverMoving(order: RoverOrder, now: number) {
  return order.kind === 'patrol' || (order.kind === 'waypoint' && now - order.started < order.duration)
}

export function roverPosition(order: RoverOrder, explorer: Coordinate, now: number): Coordinate {
  if (order.kind === 'stopped') return order.position
  const elapsed = Math.max(0, now - order.started)
  if (order.kind === 'waypoint') {
    return elapsed >= order.duration ? order.target : interpolate(order.from, order.target, elapsed / order.duration)
  }

  const angle = Math.max(0, elapsed - patrolApproach) / patrolLap * Math.PI * 2
  const longitudeScale = Math.cos(explorer[0] * Math.PI / 180)
  const patrolPoint: Coordinate = [
    explorer[0] + Math.cos(angle) * order.radius / metersPerDegree,
    explorer[1] + Math.sin(angle) * order.radius / (metersPerDegree * longitudeScale),
  ]
  return interpolate(order.from, patrolPoint, Math.min(1, elapsed / patrolApproach))
}
