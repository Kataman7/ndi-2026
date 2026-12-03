import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, expect, it, vi } from 'vitest'
import { GoogleReliefMap } from './GoogleReliefMap'
import { actorPositions, canyon, observation, routeProgress, timing } from './mission'
import type { MissionMapProps } from './MissionMap'

class ReliefScene extends HTMLElement {}
class ReliefPin extends HTMLElement { position?: google.maps.LatLngLiteral }
class ReliefObservation extends ReliefPin {}
class ReliefGlyph extends HTMLElement {}
class ReliefLine extends HTMLElement { path?: google.maps.LatLngLiteral[] }
customElements.define('test-relief-scene', ReliefScene)
customElements.define('test-relief-pin', ReliefPin)
customElements.define('test-relief-observation', ReliefObservation)
customElements.define('test-relief-glyph', ReliefGlyph)
customElements.define('test-relief-line', ReliefLine)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('reveals a ready 3D scene, updates the shared positions and handles runtime errors', async () => {
  vi.stubGlobal('google', { maps: { importLibrary: async () => ({
    PinElement: ReliefGlyph,
    Map3DElement: ReliefScene,
    Marker3DElement: ReliefPin,
    Marker3DInteractiveElement: ReliefObservation,
    Polyline3DElement: ReliefLine,
  }) } })
  const props: MissionMapProps = {
    route: 'access-road', elapsed: 0, playing: false, canFollow: true, reported: false,
    selectedActor: null, alternateVisible: false, positions: actorPositions('access-road', 0, false),
    picker: null, destinationError: false, onDestination: vi.fn(), onActor: vi.fn(), onObservation: vi.fn(),
  }
  const hooks = { apiKey: 'test', onReady: vi.fn(), onUnavailable: vi.fn() }
  const { container, rerender } = render(<GoogleReliefMap {...props} {...hooks} />)
  await waitFor(() => expect(container.querySelector('test-relief-scene')).toBeTruthy())
  const scene = container.querySelector('test-relief-scene')!
  const steady = Object.assign(new Event('gmp-steadychange'), { isSteady: true })
  expect(screen.queryByRole('region', { name: 'Relief 3D de la mission' })).toBeNull()
  act(() => { fireEvent(scene, steady) })
  expect(screen.getByRole('region', { name: 'Relief 3D de la mission' })).toBeTruthy()
  expect(hooks.onReady).toHaveBeenCalledTimes(1)
  expect(scene.querySelectorAll('test-relief-line')).toHaveLength(1)

  const positions = actorPositions('access-road', timing.observation, true)
  rerender(<GoogleReliefMap {...props} {...hooks} positions={positions} elapsed={timing.observation} reported destinationPin={canyon} />)
  const pins = scene.querySelectorAll<ReliefObservation>('test-relief-observation')
  expect(pins[0].position).toEqual({ lat: positions.explorer[0], lng: positions.explorer[1] })
  expect(pins[3].position).toEqual({ lat: observation.position[0], lng: observation.position[1] })
  const paths = [...scene.querySelectorAll<ReliefLine>('test-relief-line')].map((line) => line.path?.length)
  expect(paths).toContain(routeProgress('access-road', timing.observation).traveled.length)
  fireEvent(pins[3], new Event('gmp-click'))
  expect(props.onObservation).toHaveBeenCalledOnce()
  fireEvent(scene, new Event('gmp-error'))
  expect(hooks.onUnavailable).toHaveBeenCalledOnce()
})
