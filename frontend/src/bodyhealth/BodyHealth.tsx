import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { usePoll } from '../usePoll'
import { AdvicePanel } from './AdvicePanel'
import { AlertPanel } from './AlertPanel'
import { Anatomy3D } from './Anatomy3D'
import { HeaderBar } from './HeaderBar'
import { ScenarioPanel } from './ScenarioPanel'
import { SosPanel } from './SosPanel'
import { TrendChart } from './TrendChart'
import { VitalCards } from './VitalCards'
import { WeatherWidget } from './WeatherWidget'
import './bodyhealth.css'

const LIVE_MS = 2_000 // fast enough for the 15 s escalation countdown
const TOAST_MS = 3_500

// bodyHealth, ported from BodyGuard: vitals, weather and scenarios/trends on the left, the body in the centre,
// incidents, first aid and the SOS log on the right. Full-screen like the map page.
export function BodyHealth() {
  const { data, error, refresh } = usePoll(api.bodyHealth, LIVE_MS)
  const { data: history, refresh: refreshHistory } = usePoll(api.bodyHistory, 30_000)
  const { data: scenarios } = usePoll(api.bodyScenarios, 300_000)
  const { data: sosLog, refresh: refreshSos } = usePoll(api.sosHistory, 5_000)
  const weather = usePoll(api.bodyWeather, 60_000)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [tab, setTab] = useState<'scenarios' | 'trends'>('scenarios')
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(t)
  }, [toast])

  if (!data) {
    return (
      <div className="bh">
        <p className="bh-loading" aria-busy="true">
          {error ?? 'Connexion au flux bodyHealth…'}
        </p>
      </div>
    )
  }

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await action()
      setToast(done)
      await Promise.all([refresh(), refreshSos(), refreshHistory()])
    } catch (e) {
      setToast((e as Error).message)
    }
    setBusy(false)
  }

  const sos = (incidentId: string | null = null) => run(() => api.sendSos(incidentId), 'SOS transmis au QG Star Command.')
  const log = sosLog ?? []
  const unread = log.filter((s) => !s.acknowledged).length

  return (
    <div className="bh">
      <a className="bh-skip" href="#bh-main" onClick={(event) => {
        event.preventDefault()
        main.current?.focus()
      }}>
        Aller au contenu
      </a>
      <HeaderBar data={data} live={!error} sending={busy} onSos={() => sos()} />

      {error && (
        <div className="bh-error" role="alert">
          <span>
            <strong>API indisponible :</strong> {error}
          </span>
          <button type="button" className="bh-chip" onClick={refresh}>
            Réessayer
          </button>
        </div>
      )}

      <main ref={main} id="bh-main" className="bh-grid" tabIndex={-1}>
        <section className="bh-center" aria-label="Carte du corps">
          <Anatomy3D zones={data.zones} risk={data.risk} />
        </section>

        <aside className="bh-left">
          <VitalCards
            data={data}
            busy={busy}
            onToggleSensor={() =>
              run(
                () => api.setBodySensor({ connected: !data.connected, missing: [] }),
                data.connected ? 'Bracelet déconnecté.' : 'Bracelet reconnecté.',
              )
            }
          />
          <WeatherWidget weather={weather.data} error={weather.error} onRefresh={weather.refresh} />
          <section className="bh-panel">
            <div className="bh-tabs" role="tablist" aria-label="Démo et tendances">
              <button type="button" role="tab" aria-selected={tab === 'scenarios'} onClick={() => setTab('scenarios')}>
                Scénarios
              </button>
              <button type="button" role="tab" aria-selected={tab === 'trends'} onClick={() => setTab('trends')}>
                Tendances
              </button>
            </div>
            {tab === 'scenarios' ? (
              <ScenarioPanel
                scenarios={scenarios ?? []}
                activeId={data.scenario_id}
                busy={busy}
                onStart={(id) => run(() => api.startBodyScenario(id), 'Scénario lancé.')}
                onStop={() => run(() => api.startBodyScenario(null), 'Scénario arrêté.')}
                onReset={() => run(api.resetBody, 'Retour aux capteurs réels.')}
              />
            ) : (
              <TrendChart history={history ?? []} />
            )}
          </section>
        </aside>

        <aside className="bh-right">
          <AlertPanel
            incidents={data.incidents}
            escalation={data.escalation}
            busy={busy}
            onAck={(id) => run(() => api.ackIncident(id), 'Incident acquitté.')}
            onResolve={(id) => run(() => api.resolveIncident(id), 'Incident résolu.')}
            onSos={(id) => sos(id)}
          />
          <AdvicePanel incidents={data.incidents} />
          <section className="bh-panel" aria-labelledby="bh-sos-title">
            <div className="bh-panel-head">
              <h2 id="bh-sos-title">Journal SOS</h2>
              {log.length > 0 && <span className={`bh-count-badge ${unread ? 'unread' : ''}`}>{log.length}</span>}
            </div>
            <SosPanel
              log={log}
              busy={busy}
              onSos={() => sos()}
              onAck={(id) => run(() => api.ackSos(id), 'SOS acquitté.')}
            />
          </section>
        </aside>
      </main>

      <footer className="bh-foot">
        Données simulées : aide à la vigilance, pas un diagnostic médical. Adapté du prototype BodyGuard.
      </footer>
      {toast && (
        <div className="bh-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
