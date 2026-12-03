import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Cockpit } from './Cockpit'
import { timing } from './mission'

vi.hoisted(() => {
  // Leaflet checks for SVG support when its module loads. jsdom implements the
  // SVG DOM but omits this browser capability method.
  Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', {
    configurable: true,
    value: () => ({}),
  })
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(820)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function prepare() {
  for (const name of ['Water supply', 'Radio check', 'Route saved']) {
    fireEvent.click(screen.getByRole('checkbox', { name }))
  }
}

it('plays the field mission, records the scout alert and continues on the chosen alternate', () => {
  render(<Cockpit />)
  expect((screen.getByRole('button', { name: 'Start mission' }) as HTMLButtonElement).disabled).toBe(true)

  click('Zoom in')
  click('Zoom out')
  click('Recenter on route')
  click('Follow explorer')
  expect(screen.getByRole('button', { name: 'Follow explorer' }).getAttribute('aria-pressed')).toBe('true')
  click('Zoom in')
  expect(screen.getByRole('button', { name: 'Follow explorer' }).getAttribute('aria-pressed')).toBe('false')
  click('Recenter on route')
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.observation) })

  expect(screen.getByRole('heading', { name: 'Possible snake ahead' })).toBeTruthy()
  expect(screen.getByText('2 receipts · 1 observation')).toBeTruthy()
  click('Preview alternate route')
  expect(screen.getByRole('heading', { name: 'Preview alternate route' })).toBeTruthy()
  expect(screen.getByText('Alternate', { exact: true })).toBeTruthy()
  click('Keep current route')
  click('Preview alternate route')
  click('Use alternate route')
  expect(screen.getByText('Gravel track', { exact: true })).toBeTruthy()

  click('Resume mission')
  act(() => { vi.advanceTimersByTime(timing.arrival - timing.observation) })
  expect(screen.getByText('The explorer has reached the destination.')).toBeTruthy()
  click('Reset mission')
  expect((screen.getByRole('checkbox', { name: 'Water supply' }) as HTMLInputElement).checked).toBe(false)
  expect(screen.queryByTitle('Open scout observation')).toBeNull()
})

it('shares the selected route and exposes both robots in base camp', () => {
  render(<Cockpit backToCockpit />)
  fireEvent.click(screen.getByRole('radio', { name: 'Gravel track, 12 minutes' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Destination' }), { target: { value: 'dune' } })
  expect(screen.getByRole('heading', { name: 'Elim Dune' })).toBeTruthy()
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.observation) })
  click('Pause mission')
  click('Base camp')
  expect(screen.getByText('None reported')).toBeTruthy()
  expect(screen.getByText('Dune trail')).toBeTruthy()
  fireEvent.click(screen.getByTitle('QrX16'))
  expect(screen.getByRole('heading', { name: 'QrX16' })).toBeTruthy()
  click('Back to mission')
  fireEvent.click(screen.getByTitle('Explorer'))
  expect(screen.getByRole('heading', { name: 'Explorer' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Back to cockpit' }).getAttribute('href')).toBe('#/')
})

it('switches basemaps and expands the phone map without changing the mission', () => {
  const { container } = render(<Cockpit />)
  expect(screen.getByRole('button', { name: 'Satellite' }).getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('img[src="/namib/sesriem-satellite.jpg"]')).toBeTruthy()
  click('Streets')
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeTruthy()
  expect(container.querySelector('img[src="/namib/sesriem-satellite.jpg"]')).toBeNull()
  click('Satellite')
  expect(screen.getByRole('link', { name: 'EOxCloudless' })).toBeTruthy()
  expect(screen.getByRole('link', { name: /Google Earth/ }).getAttribute('href')).toMatch(/^https:\/\/earth\.google\.com\//)
  click('Expand map')
  expect(container.querySelector('.namib-map-shell.is-expanded')).toBeTruthy()
  click('Shrink map')
  expect(container.querySelector('.namib-map-shell.is-expanded')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Sesriem Canyon' })).toBeTruthy()
})
