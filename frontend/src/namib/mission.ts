export type Coordinate = [latitude: number, longitude: number]
export type Destination = 'canyon' | 'dune'
export type RouteId = 'access-road' | 'gravel-track' | 'dune-trail'
export type ActorId = 'explorer' | 'CH2019' | 'QrX16'

export const imageryBounds: [Coordinate, Coordinate] = [
  [-24.565, 15.66],
  [-24.403, 15.87],
]

export const camp: Coordinate = [-24.48566, 15.8013]
const junction: Coordinate = [-24.489607, 15.80115]
export const canyon: Coordinate = [-24.517239, 15.8061]
export const dune: Coordinate = [-24.483618, 15.7866]
const crossing: Coordinate = [-24.5108, 15.8055]
const roverStaging: Coordinate = [-24.486749, 15.82125]

export const routes: Record<RouteId, {
  name: string
  destination: Destination
  minutes: number
  points: Coordinate[]
}> = {
  'access-road': {
    name: 'Main access road',
    destination: 'canyon',
    minutes: 8,
    points: [camp, [-24.4873, 15.80123], junction, [-24.4924, 15.7942],
      [-24.4992, 15.7899], [-24.507847, 15.7809], [-24.513292, 15.7869],
      [-24.517647, 15.79815], canyon],
  },
  'gravel-track': {
    name: 'Gravel track',
    destination: 'canyon',
    minutes: 12,
    points: [camp, [-24.4873, 15.80123], junction, [-24.495733, 15.8025],
      [-24.5014, 15.8036], [-24.507303, 15.80475], crossing,
      [-24.515, 15.806], canyon],
  },
  'dune-trail': {
    name: 'Dune trail',
    destination: 'dune',
    minutes: 10,
    points: [camp, [-24.486476, 15.79875], [-24.48811, 15.79245],
      [-24.4858, 15.78866], dune],
  },
}

export const destinations = {
  canyon: { name: 'Sesriem Canyon', routes: ['access-road', 'gravel-track'] as RouteId[] },
  dune: { name: 'Elim Dune', routes: ['dune-trail'] as RouteId[] },
} satisfies Record<Destination, { name: string; routes: RouteId[] }>

export const timing = { arrival: 18000, observation: 4000, tick: 80 }

export const observation = {
  id: 'inc-001',
  robotId: 'CH2019',
  time: '14:26:14',
  position: routes['access-road'].points[4],
  title: 'Possible snake ahead',
} as const

export function makeTrack(points: Coordinate[]) {
  const distances = [0]
  for (let i = 1; i < points.length; i++) {
    const [lat, lng] = points[i - 1]
    const [nextLat, nextLng] = points[i]
    // A local projection is sufficient for the small area covered by the routes.
    const longitudeScale = Math.cos((lat + nextLat) * Math.PI / 360)
    distances.push(distances[i - 1] + Math.hypot(nextLat - lat, (nextLng - lng) * longitudeScale))
  }
  return { points, distances, length: distances[distances.length - 1] }
}

const tracks = {
  'access-road': makeTrack(routes['access-road'].points),
  'gravel-track': makeTrack(routes['gravel-track'].points),
  'dune-trail': makeTrack(routes['dune-trail'].points),
}
const scoutTrack = makeTrack(routes['access-road'].points.slice(2, 5))
const stagingTrack = makeTrack([roverStaging, camp])
const roverDelay = 3500

export function interpolate(from: Coordinate, to: Coordinate, progress: number): Coordinate {
  return [from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress]
}

function trackPosition(track: ReturnType<typeof makeTrack>, distance: number) {
  const { points, distances, length } = track
  const last = points.length - 1
  if (distance <= 0) return { position: points[0], next: 1 }
  if (distance >= length) return { position: points[last], next: last }
  // The cumulative table is sorted: find the current segment by bisection
  // instead of scanning every point on each animation tick.
  let low = 1
  let high = last
  while (low < high) {
    const middle = (low + high) >> 1
    if (distances[middle] > distance) high = middle
    else low = middle + 1
  }
  const next = low
  const segmentLength = distances[next] - distances[next - 1]
  const fraction = (distance - distances[next - 1]) / segmentLength
  return { position: interpolate(points[next - 1], points[next], fraction), next }
}

export type MissionTrack = RouteId | ReturnType<typeof makeTrack>

function explorerOnRoute(route: MissionTrack, elapsed: number) {
  if (typeof route !== 'string') return trackPosition(route, elapsed / timing.arrival * route.length)
  const track = tracks[route]
  if (route === 'dune-trail') return trackPosition(track, elapsed / timing.arrival * track.length)

  // Both canyon routes share the first two legs. Reach their junction at the
  // observation time so switching routes preserves the explorer's coordinate.
  const junctionDistance = track.distances[2]
  const distance = elapsed <= timing.observation
    ? elapsed / timing.observation * junctionDistance
    : junctionDistance + (elapsed - timing.observation) / (timing.arrival - timing.observation)
      * (track.length - junctionDistance)
  return trackPosition(track, distance)
}

export function routeProgress(route: MissionTrack, elapsed: number) {
  const points = typeof route === 'string' ? routes[route].points : route.points
  const { position, next } = explorerOnRoute(route, elapsed)
  return {
    traveled: elapsed === 0 ? [] : [...points.slice(0, next), position],
    remaining: elapsed >= timing.arrival ? [] : [position, ...points.slice(next)],
  }
}

export function actorPositions(route: MissionTrack, elapsed: number, reported: boolean): Record<ActorId, Coordinate> {
  const scout = route === 'access-road'
    ? trackPosition(scoutTrack, scoutTrack.length * (0.15 + 0.85 * elapsed / timing.observation)).position
    : explorerOnRoute(route, elapsed + 2800).position

  return {
    explorer: explorerOnRoute(route, elapsed).position,
    CH2019: reported ? observation.position : scout,
    QrX16: elapsed < roverDelay
      ? trackPosition(stagingTrack, elapsed / roverDelay * stagingTrack.length).position
      : explorerOnRoute(route, elapsed - roverDelay).position,
  }
}
