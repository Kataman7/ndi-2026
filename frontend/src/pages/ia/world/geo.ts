// The 3D model is the territory of the mission map: same camp, same destinations, same routes,
// read from the map's own coordinates. Model units are kilometres from the camp: x grows to the
// east, z to the south, y is the height.

import { camp, canyon, dune, routes, type Coordinate, type RouteId } from '../../../namib/mission'

const KM_PER_DEG_LAT = 110.77
const KM_PER_DEG_LON = 111.32 * Math.cos((camp[0] * Math.PI) / 180)

export type Spot = [x: number, z: number]

export function toModel([lat, lon]: Coordinate): Spot {
  return [(lon - camp[1]) * KM_PER_DEG_LON, (camp[0] - lat) * KM_PER_DEG_LAT]
}

export const SITES = { camp: toModel(camp), dune: toModel(dune), canyon: toModel(canyon) }

export const ROUTES = Object.fromEntries(
  Object.entries(routes).map(([id, route]) => [id, route.points.map(toModel)]),
) as Record<RouteId, Spot[]>
