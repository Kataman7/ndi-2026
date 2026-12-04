import type { Sos } from '../api'
import { Icon } from './Icon'
import { clock, coords } from './labels'

type Props = { log: Sos[]; busy: boolean; onSos: () => void; onAck: (id: string) => void }

// Simulated relay to the HQ « Star Command »: latest receipt, then the full log.
export function SosPanel({ log, busy, onSos, onAck }: Props) {
  const latest = log[0]
  return (
    <div className="bh-stack">
      <div className="bh-row">
        <span className="bh-small">Relais simulé vers le QG Star Command</span>
        <button type="button" className="bh-sos small" disabled={busy} onClick={onSos}>
          <Icon name="sos" size={14} /> Envoyer un SOS
        </button>
      </div>

      {latest && (
        <div className="bh-receipt">
          <div className="bh-row">
            <span className="bh-mono bh-strong">{latest.id}</span>
            <span className="bh-badge risk-normal">{latest.status.toUpperCase()}</span>
          </div>
          <p className="bh-strong">{latest.incident_title ?? 'SOS manuel de l’explorateur'}</p>
          <p className="bh-small">
            <Icon name="pin" size={12} /> {coords(latest.lat, latest.lon)} · {latest.trigger}
          </p>
        </div>
      )}

      {log.length === 0 ? (
        <p className="bh-empty">Aucun SOS ni escalade enregistré.</p>
      ) : (
        <ul className="bh-scroll bh-stack-tight">
          {log.map((s) => (
            <li key={s.id} className="bh-log-item">
              <span className="bh-log-text">
                <span>
                  <span className="bh-mono bh-strong">{s.id}</span> <span className="bh-small">{clock(s.at)}</span>
                </span>
                <span className="bh-small">{s.incident_title ?? 'SOS manuel'}</span>
              </span>
              {s.acknowledged ? (
                <span className="bh-badge risk-normal">Vu</span>
              ) : (
                <button type="button" className="bh-chip" onClick={() => onAck(s.id)}>
                  Acquitter
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
