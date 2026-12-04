import {
  hazards, interpolate, metresBetween, planPath,
  type Coordinate, type Hazard, type HazardId, type Path, type Waypoint,
} from './mission'

// CH2019 is a ground rover with a mast camera. It drives the same network as the
// explorer and spots any hazard that comes within camera range.

export type ScoutMode = 'auto' | 'manual'
export type ScoutStep = Waypoint & { scan: boolean }
export type ScoutActivity = 'idle' | 'scanning' | 'moving' | 'holding'

export type ScoutState = {
  mode: ScoutMode
  at: Coordinate
  path: ScoutStep[]
  /** Time left looking at a sighting before moving on. */
  hold: number
  /** What the current plan is for, in words, and a key to avoid planning it twice. */
  task: string
  job: string | null
  found: HazardId[]
  /** Scanned stretches, for the map. */
  trail: Coordinate[][]
}

/** Metres per simulated millisecond. */
export const scanSpeed = 0.68
export const transitSpeed = 1.36
/** Camera detection range in metres. */
export const cameraRange = 150
export const scanHold = 1200
const substep = 13

export const scoutHome: Coordinate = [-24.489607, 15.80115]

export function initialScout(mode: ScoutMode = 'auto'): ScoutState {
  return { mode, at: scoutHome, path: [], hold: 0, task: 'Standing by', job: null, found: [], trail: [] }
}

export function activity(state: ScoutState): ScoutActivity {
  if (state.hold > 0) return 'holding'
  if (!state.path.length) return 'idle'
  return state.path[0].scan ? 'scanning' : 'moving'
}

export const known = (state: ScoutState) => hazards.filter((hazard) => state.found.includes(hazard.id))

export function setMode(state: ScoutState, mode: ScoutMode): ScoutState {
  return { ...stop(state), mode }
}

export function stop(state: ScoutState): ScoutState {
  return { ...state, path: [], hold: 0, task: 'Standing by', job: null }
}

/** Drive to the start of `route` (without scanning), then scan it to the end. */
export function scanRoute(state: ScoutState, route: Path, task: string, job: string | null = null): ScoutState {
  const start = route.points[0]
  const approach = metresBetween(state.at, start) > 20 ? planPath(state.at, start, { known: known(state) }).waypoints : []
  return {
    ...state, task, job,
    path: [...approach.map((step) => ({ ...step, scan: false })), ...route.waypoints.map((step) => ({ ...step, scan: true }))],
  }
}

/** Drive somewhere with the camera on. */
export function driveTo(state: ScoutState, point: Coordinate): ScoutState {
  const route = planPath(state.at, point, { known: known(state) })
  return { ...state, task: 'to the chosen point', job: null, path: route.waypoints.map((step) => ({ ...step, scan: true })) }
}

function record(state: ScoutState, position: Coordinate) {
  const last = state.trail.at(-1)
  const end = last?.at(-1)
  if (last && end && metresBetween(end, position) < 30) state.trail[state.trail.length - 1] = [...last, position]
  else state.trail.push([position])
}

/** Advance the rover by `elapsed` milliseconds. `spotted` lists hazards found on this tick. */
export function stepScout(previous: ScoutState, elapsed: number) {
  const state: ScoutState = { ...previous, path: [...previous.path], trail: [...previous.trail], found: [...previous.found] }
  const spotted: Hazard[] = []
  let budget = elapsed
  if (state.hold > 0) {
    const used = Math.min(budget, state.hold)
    state.hold -= used
    budget -= used
  }
  while (budget > 0 && state.path.length && !spotted.length) {
    const next = state.path[0]
    const speed = next.scan ? scanSpeed : transitSpeed
    const gap = metresBetween(state.at, next.at)
    const move = Math.min(gap, budget * speed)
    budget -= move / speed
    const from = state.at
    const steps = Math.max(1, Math.ceil(move / substep))
    for (let i = 1; i <= steps; i++) {
      state.at = move >= gap && i === steps ? next.at : interpolate(from, next.at, gap ? move * i / steps / gap : 1)
      if (next.scan) record(state, state.at)
      for (const hazard of hazards) {
        if (!state.found.includes(hazard.id) && metresBetween(state.at, hazard.at) <= cameraRange) {
          state.found.push(hazard.id)
          spotted.push(hazard)
        }
      }
      if (spotted.length) break
    }
    if (state.at === next.at) state.path.shift()
  }
  if (spotted.length) state.hold = scanHold
  return { state, spotted }
}

/** Where along `route` the rover is closest, so it can scan from there onwards. */
export function joinFrom(state: ScoutState, route: Coordinate[]) {
  let best = { index: 0, gap: Infinity }
  for (let i = 0; i < route.length; i++) {
    const gap = metresBetween(state.at, route[i])
    if (gap < best.gap) best = { index: i, gap }
  }
  return best.index
}

/** One line describing what the rover is doing. */
export function scoutStatus(state: ScoutState) {
  switch (activity(state)) {
    case 'holding': return 'Analysing a sighting…'
    case 'scanning': return `Scanning ${state.task}`
    case 'moving': return `Driving to scan ${state.task}`
    default: return 'Standing by'
  }
}
