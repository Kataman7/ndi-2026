import { expect, it, vi } from 'vitest'
import { camp, canyon, type Coordinate } from './mission'
import { planDestination } from './routePlanner'

const remoteTrail = vi.hoisted((): [Coordinate, Coordinate] => [[-24.6, 15.90], [-24.6, 15.91]])

vi.mock('./mission', async (importOriginal) => {
  const mission = await importOriginal<typeof import('./mission')>()
  return {
    ...mission,
    routes: {
      ...mission.routes,
      'dune-trail': { ...mission.routes['dune-trail'], points: remoteTrail },
    },
  }
})

it('rejects an isolated trail while still offering connected and explicit off-track routes', () => {
  const target = remoteTrail[1]
  expect(planDestination(target)).toBeNull()
  expect(planDestination(canyon)?.options[0].track.points.at(-1)).toEqual(canyon)
  const free = planDestination(target, true)
  expect(free?.options[0].profile).toBe('off-track')
  expect(free?.options[0].track.points).toEqual([camp, target])
})
