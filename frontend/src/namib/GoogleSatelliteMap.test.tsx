import { act, cleanup, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, expect, it, vi } from 'vitest'
import { GoogleSatelliteMap } from './GoogleSatelliteMap'
import { actorPositions, canyon, routes } from './mission'
import type { MissionMapProps } from './MissionMap'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows trail guides only in track-picking mode and forwards a map tap', async () => {
  const callbacks = new Map<string, (event?: unknown) => void>()
  const addListener = (event: string, callback: (event?: unknown) => void) => {
    callbacks.set(event, callback)
    return { remove: () => callbacks.delete(event) }
  }
  const layers: { options: google.maps.PolylineOptions; setVisible: ReturnType<typeof vi.fn> }[] = []
  class Polyline {
    setVisible = vi.fn()
    setPath = vi.fn()
    setMap = vi.fn()
    constructor(options: google.maps.PolylineOptions) {
      layers.push({ options, setVisible: this.setVisible })
    }
  }
  class GoogleMap {
    addListener = addListener
    fitBounds = vi.fn()
    private readonly node: HTMLElement
    constructor(node: HTMLElement) { this.node = node }
    getDiv() { return this.node }
  }
  vi.stubGlobal('google', { maps: {
    importLibrary: async (library: string) => library === 'maps'
      ? { Map: GoogleMap }
      : { AdvancedMarkerElement: class {
        addListener = () => ({ remove: vi.fn() })
        classList = document.createElement('span').classList
      } },
    Polyline,
    LatLngBounds: class { extend = vi.fn() },
    Circle: class {
      setCenter = vi.fn()
      setRadius = vi.fn()
      setVisible = vi.fn()
      setMap = vi.fn()
    },
    event: { clearInstanceListeners: vi.fn() },
  } })
  const props: MissionMapProps = {
    route: 'access-road', elapsed: 0, playing: false, canFollow: true, reported: false,
    selectedActor: null, alternateVisible: false, positions: actorPositions('access-road', 0, false),
    picker: 'track', destinationError: false, onDestination: vi.fn(), onActor: vi.fn(), onObservation: vi.fn(),
  }
  const shared = { apiKey: 'test', following: false, onManualCamera: vi.fn(), onReady: vi.fn(), onUnavailable: vi.fn() }
  const { rerender } = render(<GoogleSatelliteMap {...props} {...shared} />)
  await waitFor(() => expect(callbacks.has('tilesloaded')).toBe(true))
  act(() => callbacks.get('tilesloaded')?.())
  expect(screen.getByRole('region', { name: 'Google satellite expedition map' })).toBeTruthy()

  const guides = layers.filter(({ options }) => options.path)
  expect(guides).toHaveLength(Object.keys(routes).length)
  for (const guide of guides) expect(guide.setVisible).toHaveBeenLastCalledWith(true)
  const event = { latLng: { lat: () => canyon[0], lng: () => canyon[1] } }
  act(() => callbacks.get('click')?.(event))
  expect(props.onDestination).toHaveBeenCalledWith(canyon)

  rerender(<GoogleSatelliteMap {...props} {...shared} picker={null} />)
  for (const guide of guides) expect(guide.setVisible).toHaveBeenLastCalledWith(false)
  act(() => callbacks.get('click')?.(event))
  expect(props.onDestination).toHaveBeenCalledTimes(1)
})
