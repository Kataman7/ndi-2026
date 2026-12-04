import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { createRef } from 'preact'
import { afterEach, expect, it, vi } from 'vitest'
import { GoogleSatelliteMap } from './GoogleSatelliteMap'
import { actorPositions, canyon, makeTrack, camp, observation, routes } from './mission'
import { authFailureEvent, type GoogleMapControls } from './googleMapsLoader'
import type { MissionMapProps } from './MissionMap'
import { scoutHazards } from './scoutHazards'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function mockSdk() {
  const callbacks = new Map<string, (event?: unknown) => void>()
  const addListener = (event: string, callback: (event?: unknown) => void) => {
    callbacks.set(event, callback)
    return { remove: () => callbacks.delete(event) }
  }
  const layers: Polyline[] = []
  const pins: Pin[] = []
  const maps: GoogleMap[] = []
  class Polyline {
    setVisible = vi.fn()
    setPath = vi.fn()
    setMap = vi.fn()
    readonly options: google.maps.PolylineOptions
    constructor(options: google.maps.PolylineOptions) { this.options = options; layers.push(this) }
  }
  class Pin {
    classList = document.createElement('span').classList
    map: GoogleMap | null = null
    position?: google.maps.LatLngLiteral
    click?: () => void
    readonly options: google.maps.marker.AdvancedMarkerElementOptions
    constructor(options: google.maps.marker.AdvancedMarkerElementOptions) { this.options = options; pins.push(this) }
    addListener(_event: string, callback: () => void) {
      this.click = callback
      return { remove: vi.fn() }
    }
  }
  const center = { equals: vi.fn().mockReturnValue(false) }
  const patrol = { setCenter: vi.fn(), setRadius: vi.fn(), setVisible: vi.fn(), setMap: vi.fn() }
  class GoogleMap {
    addListener = addListener
    fitBounds = vi.fn()
    private readonly node: HTMLElement
    getZoom = vi.fn<() => number | undefined>().mockReturnValue(16)
    setZoom = vi.fn()
    getCenter = vi.fn().mockReturnValue(center)
    setCenter = vi.fn()
    constructor(node: HTMLElement) { this.node = node; maps.push(this) }
    getDiv() { return this.node }
  }
  vi.stubGlobal('google', { maps: {
    importLibrary: async (library: string) => library === 'maps'
      ? { Map: GoogleMap }
      : { AdvancedMarkerElement: Pin },
    Polyline,
    LatLngBounds: class { extend = vi.fn() },
    Circle: class { constructor() { return patrol } },
    event: { clearInstanceListeners: vi.fn() },
  } })
  return { callbacks, layers, pins, maps, center, patrol }
}

function testProps() {
  const props: MissionMapProps = {
    route: 'access-road', elapsed: 0, playing: false, canFollow: true, reported: false,
    selectedActor: null, alternateVisible: false, positions: actorPositions('access-road', 0, false),
    picker: 'track', destinationError: false, onDestination: vi.fn(), onActor: vi.fn(), onObservation: vi.fn(),
  }
  const shared = { apiKey: 'test', following: false, onManualCamera: vi.fn(), onReady: vi.fn(), onUnavailable: vi.fn() }
  return { ...props, ...shared }
}

it('shows trail guides only in track-picking mode and forwards a map tap', async () => {
  const { callbacks, layers } = mockSdk()
  const props = testProps()
  const { rerender } = render(<GoogleSatelliteMap {...props} />)
  await waitFor(() => expect(callbacks.has('tilesloaded')).toBe(true))
  act(() => callbacks.get('tilesloaded')?.())
  expect(screen.getByRole('region', { name: 'Google satellite expedition map' })).toBeTruthy()

  const guides = layers.filter(({ options }) => options.path)
  expect(guides).toHaveLength(Object.keys(routes).length)
  for (const guide of guides) expect(guide.setVisible).toHaveBeenLastCalledWith(true)
  const event = { latLng: { lat: () => canyon[0], lng: () => canyon[1] } }
  act(() => callbacks.get('click')?.(event))
  expect(props.onDestination).toHaveBeenCalledWith(canyon)

  rerender(<GoogleSatelliteMap {...props} picker={null} />)
  for (const guide of guides) expect(guide.setVisible).toHaveBeenLastCalledWith(false)
  act(() => callbacks.get('click')?.(event))
  expect(props.onDestination).toHaveBeenCalledTimes(1)
})

it('controls the camera and keeps overlays in sync across route and patrol changes', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  const sdk = mockSdk()
  const props = testProps()
  const controls = createRef<GoogleMapControls>()
  const { rerender, unmount } = render(<GoogleSatelliteMap {...props} ref={controls} />)
  await waitFor(() => expect(sdk.callbacks.has('tilesloaded')).toBe(true))
  act(() => {
    sdk.callbacks.get('tilesloaded')?.()
    sdk.callbacks.get('tilesloaded')?.()
  })
  expect(props.onReady).toHaveBeenCalledOnce()
  const map = sdk.maps[0]
  controls.current?.zoom(true)
  expect(map.setZoom).toHaveBeenLastCalledWith(17)
  map.getZoom.mockReturnValue(undefined)
  controls.current?.zoom(false)
  expect(map.setZoom).toHaveBeenLastCalledWith(12)

  const path = makeTrack([camp, canyon])
  const positions = actorPositions('access-road', 1000, true)
  const onHazards = vi.fn()
  const scenario = { ...props, route: path, positions, following: true, reported: true,
    selectedActor: 'explorer' as const, alternateVisible: true, destinationPin: canyon,
    roverTarget: camp, patrolRadius: 100, discovered: [scoutHazards[0].id], onHazards }
  rerender(<GoogleSatelliteMap {...scenario} ref={controls} />)
  expect(map.setCenter).toHaveBeenCalledWith({ lat: positions.explorer[0], lng: positions.explorer[1] })
  sdk.center.equals.mockReturnValue(true)
  rerender(<GoogleSatelliteMap {...scenario} alternateVisible={false} comparisonTrack={path} ref={controls} />)
  expect(map.setCenter).toHaveBeenCalledOnce()
  map.getCenter.mockReturnValue(undefined)
  rerender(<GoogleSatelliteMap {...scenario} ref={controls} />)
  expect(map.setCenter).toHaveBeenCalledTimes(2)
  expect(sdk.patrol.setRadius).toHaveBeenLastCalledWith(100)
  rerender(<GoogleSatelliteMap {...scenario} alternateVisible={false} comparisonTrack={path} ref={controls} />)
  expect(sdk.layers[2].setPath).toHaveBeenLastCalledWith(path.points.map(([lat, lng]) => ({ lat, lng })))
  expect(sdk.patrol.setRadius).toHaveBeenLastCalledWith(100)
  expect(sdk.patrol.setVisible).toHaveBeenLastCalledWith(true)
  expect(sdk.pins.find(({ options }) => options.title === 'Destination')?.position).toEqual({ lat: canyon[0], lng: canyon[1] })
  const sighting = sdk.pins.find(({ options }) => options.title === 'Scout observation')
  expect(sighting?.position).toEqual({ lat: observation.position[0], lng: observation.position[1] })
  sighting?.click?.()
  sdk.pins.find(({ options }) => options.title === 'CH2019')?.click?.()
  expect(props.onObservation).toHaveBeenCalledOnce()
  expect(props.onActor).toHaveBeenCalledWith('CH2019')
  const hazard = sdk.pins.find(({ options }) => options.title === scoutHazards[0].title)
  expect(hazard?.map).toBe(map)
  expect(hazard?.position).toEqual({ lat: scoutHazards[0].position[0], lng: scoutHazards[0].position[1] })
  hazard?.click?.()
  expect(onHazards).toHaveBeenCalledOnce()

  const mapRegion = screen.getByRole('region', { name: 'Google satellite expedition map' })
  fireEvent.touchStart(mapRegion, { touches: [{}] })
  expect(props.onManualCamera).toHaveBeenCalledTimes(0)
  fireEvent.touchStart(mapRegion, { touches: [{}, {}] })
  fireEvent.wheel(mapRegion)
  expect(props.onManualCamera).toHaveBeenCalledTimes(2)
  controls.current?.frame()
  expect(map.fitBounds).toHaveBeenCalledTimes(3)
  expect(map.fitBounds).toHaveBeenLastCalledWith(expect.anything(), { left: 350, right: 55, top: 125, bottom: 50 })

  unmount()
  expect(sdk.patrol.setMap).toHaveBeenLastCalledWith(null)
  expect(sdk.pins.every((pin) => pin.map === null)).toBe(true)
  expect(sdk.callbacks.size).toBe(0)
})

it('signals when map tiles time out or Google reports an authentication failure', async () => {
  vi.useFakeTimers()
  const sdk = mockSdk()
  const props = testProps()
  const { unmount } = render(<GoogleSatelliteMap {...props} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(18000) })
  expect(sdk.callbacks.has('tilesloaded')).toBe(true)
  expect(props.onUnavailable).toHaveBeenCalledOnce()
  fireEvent(window, new Event(authFailureEvent))
  expect(props.onUnavailable).toHaveBeenCalledTimes(2)
  unmount()
  fireEvent(window, new Event(authFailureEvent))
  expect(props.onUnavailable).toHaveBeenCalledTimes(2)
})

it('discards a late SDK import when satellite mode is closed during loading', async () => {
  const { maps } = mockSdk()
  const sdk = google.maps
  const importNow = sdk.importLibrary
  let resume!: () => void
  const gate = new Promise<void>((resolve) => { resume = resolve })
  const load = vi.spyOn(sdk, 'importLibrary').mockImplementation(async (name) => {
    await gate
    return importNow(name)
  })
  const props = testProps()
  const { unmount } = render(<GoogleSatelliteMap {...props} />)
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  unmount()
  await act(async () => { resume(); await gate })
  expect(maps).toHaveLength(0)
  expect(props.onReady).not.toHaveBeenCalled()
  expect(props.onUnavailable).not.toHaveBeenCalled()
})
