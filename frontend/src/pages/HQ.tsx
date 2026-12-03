import { api } from '../api'
import { usePoll } from '../usePoll'

const STATUS = { nominal: 'Nominal', attention: 'Attention', danger: 'Danger' } as const

// QG « Star Command »: what the HQ watches remotely.
export function HQ() {
  const { data: s, error } = usePoll(api.hq, 5000)
  if (!s) return <p aria-busy="true">{error ?? 'Liaison avec le QG…'}</p>
  return (
    <section>
      <h1>QG Star Command</h1>
      <p className={`card verdict status-${s.status}`}>
        <span className="big">{STATUS[s.status]}</span>
      </p>
      <dl className="facts">
        <dt>Position</dt>
        <dd>
          {s.position.lat}, {s.position.lon} ({s.position.distance_to_camp_km} km du camp)
        </dd>
        <dt>Constantes</dt>
        <dd>
          {s.vitals.heart_rate_bpm} bpm · {s.vitals.body_temp_c} °C · hydratation {s.vitals.hydration_pct} %
        </dd>
        <dt>Vigilance</dt>
        <dd>
          {s.vigilance}
          {s.vigilance_overdue && ' (test en retard)'}
        </dd>
        <dt>Alertes</dt>
        <dd>
          {s.active_alerts} actives, {s.critical_alerts} critiques
        </dd>
        <dt>Protocoles à faire</dt>
        <dd>{s.tasks_due}</dd>
      </dl>
    </section>
  )
}
