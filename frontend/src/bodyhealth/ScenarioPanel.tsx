import type { BodyScenario } from '../api'
import { RISK_LABEL } from './labels'

type Props = {
  scenarios: BodyScenario[]
  activeId: string | null
  busy: boolean
  onStart: (id: string) => void
  onStop: () => void
  onReset: () => void
}

// Demo situations for the jury: one tap shows the incident, the body zone and the first aid.
export function ScenarioPanel({ scenarios, activeId, busy, onStart, onStop, onReset }: Props) {
  return (
    <div className="bh-stack">
      <div className="bh-row">
        <span className="bh-small">Choisir une situation à simuler</span>
        <span className="bh-row-tight">
          {activeId && (
            <button type="button" className="bh-chip warn" disabled={busy} onClick={onStop}>
              Arrêter
            </button>
          )}
          <button type="button" className="bh-chip" disabled={busy} onClick={onReset}>
            Réinitialiser
          </button>
        </span>
      </div>
      <ul className="bh-scroll bh-stack-tight">
        {scenarios.map((s) => {
          const active = s.id === activeId
          return (
            <li key={s.id}>
              <button
                type="button"
                className={`bh-scenario ${active ? 'active' : ''}`}
                aria-pressed={active}
                disabled={busy}
                onClick={() => onStart(s.id)}
              >
                <span className="bh-row">
                  <span className="bh-scenario-name">
                    <span className={`bh-dot risk-${s.risk}`} />
                    {s.name}
                  </span>
                  <span className={`bh-badge risk-${s.risk}`}>{RISK_LABEL[s.risk]}</span>
                </span>
                {active && <span className="bh-small bh-block">{s.description}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
