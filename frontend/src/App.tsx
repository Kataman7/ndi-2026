import { lazy, Suspense, useEffect, useState } from 'react'
import './App.css'
import { AlertBanner } from './components/AlertBanner'
import { McpProposals } from './components/McpProposals'
import { Assistant } from './pages/Assistant'
import { Checklist } from './pages/Checklist'
import { Cockpit } from './pages/Cockpit'
import { HQ } from './pages/HQ'
import { Logs } from './pages/Logs'
import { Vigilance } from './pages/Vigilance'

const MapCockpit = lazy(() => import('./namib/Cockpit').then(({ Cockpit }) => ({ default: Cockpit })))
const BodyHealth = lazy(() => import('./bodyhealth/BodyHealth').then(({ BodyHealth }) => ({ default: BodyHealth })))
const Escape = lazy(() => import('./escape/Escape').then(({ Escape }) => ({ default: Escape })))

// Minimal hash router: no dependency, works with the SPA fallback of the backend.
const ROUTES = {
  home: { label: 'Cockpit', page: Cockpit },
  map: { label: 'Carte', page: MapCockpit },
  checklist: { label: 'Check-list', page: Checklist },
  vigilance: { label: 'Vigilance', page: Vigilance },
  bodyhealth: { label: 'bodyHealth', page: BodyHealth },
  hq: { label: 'QG', page: HQ },
  escape: { label: 'Escape', page: Escape },
  ia: { label: 'IA', page: Assistant },
  'admin/logs': { label: 'Logs', page: Logs },
} as const
type Route = keyof typeof ROUTES

function useRoute(): Route {
  const read = (): Route => {
    const r = location.hash.replace(/^#\/?/, '')
    return r in ROUTES ? (r as Route) : 'home'
  }
  const [route, setRoute] = useState<Route>(read)
  useEffect(() => {
    const on = () => setRoute(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export default function App() {
  const route = useRoute()
  if (route === 'map') {
    return (
      <Suspense fallback={<main aria-busy="true">Chargement de la carte…</main>}>
        <MapCockpit backToCockpit />
      </Suspense>
    )
  }
  if (route === 'bodyhealth') {
    // Full-screen like the map: BodyGuard's dark dashboard brings its own header.
    return (
      <Suspense fallback={<main aria-busy="true">Chargement de bodyHealth…</main>}>
        <BodyHealth />
      </Suspense>
    )
  }

  const Page = ROUTES[route].page
  return (
    <>
      <a className="skip" href="#main">
        Aller au contenu
      </a>
      <header className="topbar">
        <strong>Namib</strong>
        <nav aria-label="Navigation principale">
          {(Object.keys(ROUTES) as Route[]).map((r) => (
            <a key={r} href={r === 'home' ? '#/' : `#/${r}`} aria-current={route === r ? 'page' : undefined}>
              {ROUTES[r].label}
            </a>
          ))}
        </nav>
      </header>
      <AlertBanner />
      {route !== 'ia' && <McpProposals variant="banner" />}
      <main id="main">
        <Suspense fallback={<p aria-busy="true">Chargement…</p>}>
          <Page />
        </Suspense>
      </main>
      <footer className="foot">
        Astuce : <code>curl {location.host}</code> affiche le cockpit en mode terminal.
      </footer>
    </>
  )
}
