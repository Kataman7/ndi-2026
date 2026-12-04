import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { createRef } from 'preact'
import { afterEach, expect, it, vi } from 'vitest'
import { GoogleReliefMap, type GoogleReliefControls } from './GoogleReliefMap'
import { actorPositions, camp, canyon, makeTrack, observation, routeProgress, routes, timing } from './mission'
import type { MissionMapProps } from './MissionMap'
import { scoutHazards } from './scoutHazards'

class ReliefScene extends HTMLElement {
  tilt: number | null = 58
  heading: number | null = 0
  range: number | null = 6800
}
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
  vi.useRealTimers()
})

function mockLibraries() {
  return {
    PinElement: ReliefGlyph,
    Map3DElement: ReliefScene,
    Marker3DElement: ReliefPin,
    Marker3DInteractiveElement: ReliefObservation,
    Polyline3DElement: ReliefLine,
  }
}

function testProps() {
  const props: MissionMapProps = {
    route: 'access-road', elapsed: 0, playing: false, canFollow: true, reported: false,
    selectedActor: null, alternateVisible: false, positions: actorPositions('access-road', 0, false),
    picker: null, destinationError: false, onDestination: vi.fn(), onActor: vi.fn(), onObservation: vi.fn(),
  }
  const hooks = { apiKey: 'test', onReady: vi.fn(), onUnavailable: vi.fn() }
  return { ...props, ...hooks }
}

it('reveals a ready 3D scene, updates the shared positions and handles runtime errors', async () => {
  vi.stubGlobal('google', { maps: { importLibrary: async () => mockLibraries() } })
  const props = testProps()
  const camera = createRef<GoogleReliefControls>()
  const { container, rerender } = render(<GoogleReliefMap {...props} ref={camera} />)
  await waitFor(() => expect(container.querySelector('test-relief-scene')).toBeTruthy())
  const scene = container.querySelector<ReliefScene>('test-relief-scene')!
  const steady = Object.assign(new Event('gmp-steadychange'), { isSteady: true })
  expect(screen.queryByRole('region', { name: 'Relief 3D de la mission' })).toBeNull()
  expect(scene.parentElement?.hasAttribute('inert')).toBe(true)
  const settling = Object.assign(new Event('gmp-steadychange'), { isSteady: false })
  fireEvent(scene, settling)
  expect(props.onReady).not.toHaveBeenCalled()
  act(() => { fireEvent(scene, steady) })
  expect(screen.getByRole('region', { name: 'Relief 3D de la mission' })).toBeTruthy()
  expect(props.onReady).toHaveBeenCalledTimes(1)
  expect(scene.querySelectorAll('test-relief-line')).toHaveLength(1)

  expect(scene.parentElement?.hasAttribute('inert')).toBe(false)
  camera.current?.tilt()
  expect(scene.tilt).toBe(70)
  expect(scene.range).toBe(6800)
  camera.current?.tilt()
  expect(scene.tilt).toBe(0)
  camera.current?.rotate(false)
  expect(scene.heading).toBe(315)
  camera.current?.rotate(true)
  expect(scene.heading).toBe(0)
  camera.current?.zoom(true)
  expect(scene.range).toBe(5100)
  camera.current?.zoom(false)
  expect(scene.range).toBeCloseTo(6783)
  camera.current?.frame()
  expect(scene.range).toBe(6800)

  scene.tilt = null
  scene.heading = null
  scene.range = null
  camera.current?.tilt()
  camera.current?.rotate(true)
  camera.current?.zoom(true)
  expect([scene.tilt, scene.heading, scene.range]).toEqual([70, 45, 5100])

  rerender(<GoogleReliefMap {...props} ref={camera} suspended />)
  expect(scene.parentElement?.hasAttribute('inert')).toBe(true)
  expect(screen.queryByRole('region', { name: 'Relief 3D de la mission' })).toBeNull()

  const positions = actorPositions('access-road', timing.observation, true)
  const onHazards = vi.fn()
  rerender(<GoogleReliefMap {...props} ref={camera} positions={positions} elapsed={timing.observation} reported
    destinationPin={canyon} discovered={[scoutHazards[0].id]} onHazards={onHazards} />)
  const pins = scene.querySelectorAll<ReliefObservation>('test-relief-observation')
  expect(pins[0].position).toEqual({ lat: positions.explorer[0], lng: positions.explorer[1] })
  expect(pins[3].position).toEqual({ lat: observation.position[0], lng: observation.position[1] })
  const paths = [...scene.querySelectorAll<ReliefLine>('test-relief-line')].map((line) => line.path?.length)
  expect(paths).toContain(routeProgress('access-road', timing.observation).traveled.length)
  fireEvent(pins[3], new Event('gmp-click'))
  expect(props.onObservation).toHaveBeenCalledOnce()
  expect(pins[4].position).toEqual({ lat: scoutHazards[0].position[0], lng: scoutHazards[0].position[1] })
  fireEvent(pins[4], new Event('gmp-click'))
  expect(onHazards).toHaveBeenCalledOnce()
  const customRoute = makeTrack([camp, canyon])
  rerender(<GoogleReliefMap {...props} ref={camera} route={customRoute} alternateVisible roverTarget={canyon} />)
  expect(scene.querySelectorAll('test-relief-line')).toHaveLength(2)
  expect([...scene.querySelectorAll<ReliefLine>('test-relief-line')].some((line) =>
    line.path?.length === routes['gravel-track'].points.length)).toBe(true)
  const map = scene as ReliefScene & { center?: google.maps.LatLngAltitudeLiteral }
  camera.current?.frame()
  expect(map.center?.lat).toBeCloseTo((camp[0] + canyon[0]) / 2)
  expect(scene.querySelectorAll('test-relief-observation')).toHaveLength(3)
  fireEvent(scene, new Event('gmp-error'))
  expect(props.onUnavailable).toHaveBeenCalledOnce()
})

it('reports a loading timeout when the SDK has initialized without a visible scene', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('google', { maps: { importLibrary: async () => mockLibraries() } })
  const props = testProps()
  render(<GoogleReliefMap {...props} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(32000) })
  expect(props.onReady).not.toHaveBeenCalled()
  expect(props.onUnavailable).toHaveBeenCalledOnce()
})

it('drops a delayed SDK response when the user leaves the relief view', async () => {
  let finish!: (libraries: ReturnType<typeof mockLibraries>) => void
  const pending = new Promise<ReturnType<typeof mockLibraries>>((resolve) => { finish = resolve })
  const importLibrary = vi.fn().mockReturnValue(pending)
  vi.stubGlobal('google', { maps: { importLibrary } })
  const props = testProps()
  const { container, unmount } = render(<GoogleReliefMap {...props} />)
  await waitFor(() => expect(importLibrary).toHaveBeenCalledTimes(2))
  unmount()
  await act(async () => { finish(mockLibraries()); await pending })
  expect(container.querySelector('test-relief-scene')).toBeNull()
  expect(props.onReady).not.toHaveBeenCalled()
  expect(props.onUnavailable).not.toHaveBeenCalled()
})
