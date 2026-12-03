import { useEffect, useRef } from 'react'
import { api } from '../api'
import { usePoll } from '../usePoll'

const loadAlerts = () => api.alerts(true)

// Always visible: active alerts, newest first. Vibrates the phone on a new critical alert.
export function AlertBanner() {
  const { data: alerts, refresh } = usePoll(loadAlerts, 5000)
  const seen = useRef(new Set<number>())

  useEffect(() => {
    const fresh = (alerts ?? []).filter((a) => a.severity === 'critical' && !seen.current.has(a.id))
    fresh.forEach((a) => seen.current.add(a.id))
    if (fresh.length > 0 && 'vibrate' in navigator) navigator.vibrate([300, 100, 300])
  }, [alerts])

  if (!alerts || alerts.length === 0) return null
  return (
    <section className="alerts" aria-label="Alertes actives" aria-live="assertive">
      {alerts.map((a) => (
        <div key={a.id} role="alert" className={`alert alert-${a.severity}`}>
          <span>
            <strong>{a.severity === 'critical' ? '⚠ ' : ''}</strong>
            {a.message} <small>({a.source})</small>
          </span>
          <button className="ghost" onClick={() => api.ackAlert(a.id).then(refresh)} aria-label={`Acquitter : ${a.message}`}>
            OK
          </button>
        </div>
      ))}
    </section>
  )
}
