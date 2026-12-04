import {
  baseSpeed, camp, describe, distanceToPath, interpolate, metresBetween, places, surfacePace,
  type Coordinate, type Hazard, type Path, type PlaceId, type Waypoint,
} from './mission'

// The explorer walks a list of waypoints: along tracks at the pace of each
// surface, or across open ground to any point picked on the map.

export type Goal = { place: PlaceId } | { point: Coordinate }
export type Explorer = { at: Coordinate; path: Waypoint[]; goal: Goal | null }
export type WalkMode = 'route' | 'free'

export const initialExplorer = (): Explorer => ({ at: camp, path: [], goal: null })

export const goalPoint = (goal: Goal): Coordinate => 'place' in goal ? places[goal.place].at : goal.point
export const goalName = (goal: Goal) => 'place' in goal ? places[goal.place].name : 'the chosen point'

export function follow(explorer: Explorer, path: Path, goal: Goal): Explorer {
  return { ...explorer, path: path.waypoints, goal }
}

/** Advance the explorer. `passed` lists the points walked through, for the trail. */
export function stepExplorer(previous: Explorer, elapsed: number) {
  const state: Explorer = { ...previous, path: [...previous.path] }
  const passed: Coordinate[] = []
  let budget = elapsed
  while (budget > 0 && state.path.length) {
    const next = state.path[0]
    const speed = baseSpeed * surfacePace[next.surface]
    const gap = metresBetween(state.at, next.at)
    if (budget * speed >= gap) {
      budget -= gap / speed
      state.at = next.at
      state.path.shift()
    } else {
      state.at = interpolate(state.at, next.at, budget * speed / gap)
      budget = 0
    }
    passed.push(state.at)
  }
  return { state, passed }
}

export function remainingPath(explorer: Explorer): Coordinate[] {
  return [explorer.at, ...explorer.path.map((step) => step.at)]
}

export const ahead = (explorer: Explorer, known: Hazard[] = []) => describe(explorer.at, explorer.path, known)

export function arrivedAt(explorer: Explorer) {
  const goal = explorer.goal
  return Boolean(goal && 'place' in goal && !explorer.path.length && metresBetween(explorer.at, places[goal.place].at) < 25)
}

/** Whether the rest of the walk goes through a hazard zone. */
export function crosses(explorer: Explorer, hazard: Hazard) {
  return explorer.path.length > 0 && distanceToPath(hazard.at, remainingPath(explorer)) < hazard.radius
}

export function explorerStatus(explorer: Explorer, started: boolean) {
  if (!started) return 'At Sesriem Campsite'
  if (arrivedAt(explorer)) return `Arrived at ${goalName(explorer.goal!)}`
  if (!explorer.path.length || !explorer.goal) return 'Waiting here: pick a destination or click the map'
  return `Walking to ${goalName(explorer.goal)}`
}
