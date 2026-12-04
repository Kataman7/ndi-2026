import { useEffect, useState } from 'react'
import { api, type IncidentView, type McpActivity } from '../api'

export function Incident({ incidentId, routeError }: { incidentId?: string; routeError?: string }) {
  const [view, setView] = useState<IncidentView | null>(null)
  const [activity, setActivity] = useState<McpActivity | null>(null)
  const [error, setError] = useState('')
  const [pin, setPin] = useState('')
  const [reason, setReason] = useState('Duplicate transmission of the same observation')
  const [busy, setBusy] = useState(false)
  const [loadedId, setLoadedId] = useState('')
  const id = incidentId ?? ''

  useEffect(() => {
    if (routeError) return
    if (!id) return
    let active = true
    const load = async () => {
      try {
        const next = await api.incident(id)
        if (active) {
          setView(next)
          setLoadedId(id)
          setError('')
        }
        try {
          const events = await api.mcpActivity(id)
          if (active) setActivity(events)
        } catch {
          if (active) setActivity(null)
        }
      } catch (err) {
        if (active) {
          const message = err instanceof Error ? err.message : 'Incident could not be loaded'
          setError(message.includes('HTTP 404') ? 'Incident not found.' : message)
        }
      }
    }
    void load()
    const timer = window.setInterval(load, 2000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [id, routeError])

  const decide = async (decision: 'accept' | 'defer') => {
    if (!view?.draft) return
    setBusy(true)
    setError('')
    try {
      await api.decideIncidentReview(
        id,
        {
          draft_id: view.draft.draft_id,
          evidence_revision: view.draft.evidence_revision,
          decision,
          reason,
        },
        pin,
      )
      setView(await api.incident(id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review decision failed')
    } finally {
      setBusy(false)
    }
  }

  if (routeError) return <section><h1>Incident</h1><p className="error" role="alert">{routeError}</p></section>
  if (error && (!view || loadedId !== id)) return <section><h1>Incident</h1><p className="error" role="alert">{error}</p></section>
  if (!view || loadedId !== id) return <section><h1>Incident</h1><p className="muted">Loading incident…</p></section>

  const { incident, evidence, draft } = view
  return (
    <section>
      <h1>Incident {incident.id}</h1>
      <p className="muted">{incident.summary} · {incident.robot_id} · {incident.kind}</p>
      <div className="grid incident-counts">
        <article className="card metric"><h2>Displayed reports</h2><p className="big">{evidence.displayed_count}</p></article>
        <article className="card metric"><h2>Distinct sightings</h2><p className="big">{evidence.distinct_count}</p></article>
        <article className="card metric"><h2>Uncertainty</h2><p className="big incident-state">{evidence.uncertainty}</p></article>
      </div>

      <h2>Evidence receipts</h2>
      <table className="logs">
        <thead><tr><th>Receipt</th><th>Robot</th><th>Observation</th><th>Observed</th><th>Received</th></tr></thead>
        <tbody>
          {evidence.receipts.map((receipt) => (
            <tr key={receipt.id}>
              <td><a href={receipt.evidence_link}>{receipt.id}</a></td>
              <td>{receipt.robot_id}</td>
              <td>{receipt.source_observation_id}</td>
              <td>{receipt.observed_at}</td>
              <td>{receipt.received_at}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{evidence.calculation_rule}</p>

      {draft ? (
        <section className="incident-review" aria-live="polite">
          <h2>Review draft <span className="badge">Created via MCP</span></h2>
          <p>{draft.rationale}</p>
          <p>Status: <strong>{draft.status}</strong> · {draft.current_count} → {draft.proposed_count}</p>
          {draft.status === 'pending_review' && (
            <div className="incident-decision">
              <label>Cockpit operator PIN
                <input type="password" autoComplete="off" value={pin} onChange={(event) => setPin(event.currentTarget.value)} />
              </label>
              <label>Decision reason
                <input value={reason} maxLength={500} onChange={(event) => setReason(event.currentTarget.value)} />
              </label>
              <div className="actions">
                <button disabled={busy || !pin || !reason.trim()} onClick={() => void decide('accept')}>Accept correction</button>
                <button className="ghost" disabled={busy || !pin || !reason.trim()} onClick={() => void decide('defer')}>Leave for review</button>
              </div>
            </div>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <a href={draft.deep_link}>Open this incident in the cockpit</a>
        </section>
      ) : <p className="muted">No review draft yet. Ask the assistant to propose a duplicate review.</p>}

      <h2>Assistant activity</h2>
      <ul className="list feed" aria-live="polite" aria-busy={!activity}>
        {activity?.events.map((event) => (
          <li className="card event" key={event.id}>
            <span><strong>{new Date(event.at).toLocaleTimeString()}</strong> · {event.name} · {event.outcome}</span>
            {event.detail && <small className="muted">{event.detail}</small>}
          </li>
        ))}
      </ul>
      {activity && activity.events.length === 0 && <p className="muted">No assistant activity for this incident yet.</p>}
    </section>
  )
}