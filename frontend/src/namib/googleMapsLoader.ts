import type { Coordinate } from './mission'

export const authFailureEvent = 'namib-google-maps-auth-failure'

type GoogleWindow = Window & { namibGoogleMapsReady?: () => void; gm_authFailure?: () => void }
let mapsReady: Promise<void> | undefined

export function loadMaps(apiKey: string) {
  if (typeof google !== 'undefined' && google.maps) return Promise.resolve()
  mapsReady ??= new Promise<void>((resolve, reject) => {
    const browser = window as GoogleWindow
    browser.gm_authFailure = () => window.dispatchEvent(new Event(authFailureEvent))
    browser.namibGoogleMapsReady = () => { delete browser.namibGoogleMapsReady; resolve() }
    const src = new URL('https://maps.googleapis.com/maps/api/js')
    src.search = new URLSearchParams({
      key: apiKey, callback: 'namibGoogleMapsReady', loading: 'async', v: 'quarterly',
    }).toString()
    const script = document.createElement('script')
    script.async = true
    script.src = src.href
    script.onerror = () => {
      delete browser.namibGoogleMapsReady
      script.remove()
      mapsReady = undefined
      reject(new Error('Google Maps could not be loaded'))
    }
    document.head.append(script)
  })
  return mapsReady
}

export const latLng = ([lat, lng]: Coordinate): google.maps.LatLngLiteral => ({ lat, lng })

export type GoogleMapControls = { frame: () => void; zoom: (inward: boolean) => void }
