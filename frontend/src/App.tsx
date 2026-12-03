import { useEffect, useState } from 'react'
import './App.css'
import { Items } from './pages/Items'
import { Logs } from './pages/Logs'

// Minimal hash router: no dependency, works with the Go SPA fallback.
type Route = 'home' | 'admin/logs'

function useRoute(): Route {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'home') as Route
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
  return (
    <>
      <a className="skip" href="#main">
        Aller au contenu
      </a>
      <header className="topbar">
        <strong>NDI 2026</strong>
        <nav aria-label="Navigation principale">
          <a href="#/" aria-current={route === 'home' ? 'page' : undefined}>
            Accueil
          </a>
          <a href="#/admin/logs" aria-current={route === 'admin/logs' ? 'page' : undefined}>
            Logs (admin)
          </a>
        </nav>
      </header>
      <main id="main">{route === 'admin/logs' ? <Logs /> : <Items />}</main>
      <footer className="foot">
        Astuce : <code>curl {location.host}</code> affiche la version terminal.
      </footer>
    </>
  )
}
