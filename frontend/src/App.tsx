import { lazy, Suspense, useEffect, useState } from 'react'
import './App.css'
import { AlertBanner } from './components/AlertBanner'
import { McpProposals } from './components/McpProposals'
import { takeHandoff } from './portale/handoff'
import { Assistant } from './pages/Assistant'
import { Checklist } from './pages/Checklist'
import { Cockpit } from './pages/Cockpit'
import { HQ } from './pages/HQ'
import { Logs } from './pages/Logs'
import { Vigilance } from './pages/Vigilance'

const MapCockpit = lazy(() => import('./namib/Cockpit').then(({ Cockpit }) => ({ default: Cockpit })))
const Portale = lazy(() => import('./portale/Portale').then(({ Portale }) => ({ default: Portale })))
const BodyHealth = lazy(() => import('./bodyhealth/BodyHealth').then(({ BodyHealth }) => ({ default: BodyHealth })))

// Minimal hash router: no dependency, works with the SPA fallback of the backend.
const ROUTES = {
  accueil: { label: 'Accueil', page: Portale },
  home: { label: 'Cockpit', page: Cockpit },
  map: { label: 'Carte', page: MapCockpit },
  checklist: { label: 'Check-list', page: Checklist },
  vigilance: { label: 'Vigilance', page: Vigilance },
  bodyhealth: { label: 'bodyHealth', page: BodyHealth },
  hq: { label: 'QG', page: HQ },
  ia: { label: 'IA', page: Assistant },
  'admin/logs': { label: 'Logs', page: Logs },
} as const
type Route = keyof typeof ROUTES

function useRoute(): Route {
  // No hash at all (a fresh visit): the intro. « #/ » is the cockpit, as before.
  const read = (): Route => {
    if (!location.hash) return 'accueil'
    const r = location.hash.replace(/^#\/?/, '')
    return r in ROUTES ? (r as Route) : 'home'
  }
  const [route, setRoute] = useState<Route>(read)
  useEffect(() => {
    const on = () => {
      setRoute(read())
      document.documentElement.scrollTop = 0 // leaving the long intro: start the page at its top
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

// Rendered only on the first page after the landing: the white of the portal fading out.
function PortalOut() {
  const [on] = useState(takeHandoff)
  return on ? <div className="portal-out" aria-hidden="true" /> : null
}

export default function App() {
  const route = useRoute()
  if (route === 'accueil') {
    // The Portale intro: full screen, GSAP and its photos load only here.
    return (
      <Suspense fallback={<main aria-busy="true" />}>
        <Portale />
      </Suspense>
    )
  }
  if (route === 'map') {
    return (
      <Suspense fallback={<main aria-busy="true">Chargement de la carte…</main>}>
        <PortalOut />
        <div key={route} className="enter">
          <MapCockpit backToCockpit />
        </div>
      </Suspense>
    )
  }
  if (route === 'bodyhealth') {
    // Full-screen like the map: bodyHealth brings its own header.
    return (
      <Suspense fallback={<main aria-busy="true">Chargement de bodyHealth…</main>}>
        <PortalOut />
        <div key={route} className="enter">
          <BodyHealth />
        </div>
      </Suspense>
    )
  }

  const Page = ROUTES[route].page
  return (
    <>
      <a className="skip" href="#main">
        Aller au contenu
      </a>
      <PortalOut />
      <header className="topbar enter-bar">
        <a className="brand" href="#/accueil">
          <span className="brand-dot" aria-hidden="true" />
          Namib
        </a>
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
      <main id="main" key={route} className="enter">
        <Page />
      </main>
      <footer className="foot">
        Astuce : <code>curl {location.host}</code> affiche le cockpit en mode terminal.
      </footer>
    </>
  )
}
