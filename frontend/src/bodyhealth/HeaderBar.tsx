import { useEffect, useState } from 'react'
import type { BodyHealth } from '../api'
import { Icon } from './Icon'
import { RISK_LABEL, coords } from './labels'

type Props = { data: BodyHealth; live: boolean; sending: boolean; onSos: () => void }

// BodyGuard's sticky header: brand + explorer, link & risk pills, clock, immediate SOS.
export function HeaderBar({ data, live, sending, onSos }: Props) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const link = !data.connected
    ? { cls: 'off', label: 'Déconnecté' }
    : data.missing.length > 0
      ? { cls: 'partial', label: 'Télémétrie partielle' }
      : { cls: 'on', label: 'Bracelet relié' }

  return (
    <header className="bh-header">
      <div className="bh-brand">
        <a className="bh-logo" href="#/" title="Retour au cockpit" aria-label="Retour au cockpit">
          <Icon name="shield" size={20} />
        </a>
        <div>
          <div className="bh-brand-row">
            <h1>bodyHealth</h1>
            <span className={`bh-live ${live ? 'on' : ''}`}>
              <span className="bh-dot" />
              {live ? 'En direct' : 'Synchro…'}
            </span>
          </div>
          <p className="bh-sub">
            <span className="bh-mono bh-accent">EXP-NAMIB</span> · Explorateur solo
            <span className="bh-wide">
              {' · '}
              <Icon name="pin" size={12} /> Sesriem ({coords(data.lat, data.lon, 2)})
            </span>
          </p>
        </div>
      </div>

      <div className="bh-pills">
        <span className={`bh-pill link-${link.cls}`}>
          <Icon name="sensor" size={14} />
          <span className="bh-dot" />
          <span className="bh-wide">{link.label}</span>
        </span>
        <span className={`bh-pill risk-${data.risk}`}>
          <Icon name="alert" size={14} />
          {RISK_LABEL[data.risk]}
        </span>
        <span className="bh-pill bh-mono bh-clock">{now.toLocaleTimeString()}</span>
      </div>

      <div className="bh-actions">
        <a className="bh-btn" href="#/">
          <Icon name="back" size={14} /> Cockpit
        </a>
        <button type="button" className="bh-sos" disabled={sending} onClick={onSos}>
          <Icon name="sos" size={14} />
          {sending ? 'Envoi…' : 'SOS'}
        </button>
      </div>
    </header>
  )
}
