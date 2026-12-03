import { useEffect, useState } from 'react'
import { api, type IncidentView } from '../api'

const incidentId = () => location.hash.match(/^#\/incidents\/([^/?#]+)/)?.[1] ?? 'inc-001'

export function Incident() {
  const [view, setView] = useState<IncidentView | null>(null)
  const [error, setError] = useState('')
  const [pin, setPin] = useState('')
  const [reason, setReason] = useState('Duplicate transmission of the same observation')
  const [busy, setBusy] = useState(false)
  const id = decodeURIComponent(incidentId())

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const next = await api.incident(id)
        if (active) {
          setView(next)
          setError('')
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Incident could not be loaded')
      }
    }
    void load()
    const timer = window.setInterval(load, 2000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [id])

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

  if (error && !view) return <section><h1>Incident</h1><p className="error">{error}</p></section>
  if (!view) return <section><h1>Incident</h1><p className="muted">Loading incident…</p></section>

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
    </section>
  )
}