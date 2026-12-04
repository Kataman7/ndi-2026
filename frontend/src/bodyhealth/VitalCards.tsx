import type { BodyHealth, MetricId } from '../api'
import { Icon, type IconName } from './Icon'
import { STATUS_LABEL } from './labels'

const ICON: Record<MetricId, IconName> = { heart_rate: 'heart', body_temp: 'thermo', spo2: 'lungs', hydration: 'drop' }

type Props = { data: BodyHealth; busy: boolean; onToggleSensor: () => void }

// Two-column grid of vital signs; a missing reading shows « — » on a dashed card, never a number.
export function VitalCards({ data, busy, onToggleSensor }: Props) {
  return (
    <section className="bh-panel" aria-labelledby="bh-vitals-title">
      <div className="bh-panel-head">
        <h2 id="bh-vitals-title">Constantes</h2>
        <span className="bh-tag">Simulé</span>
      </div>
      <div className="bh-vitals">
        {data.metrics.map((m) => (
          <div key={m.id} className={`bh-metric st-${m.status}`}>
            <div className="bh-metric-head">
              <span className={`bh-metric-name ic-${m.id}`}>
                <Icon name={ICON[m.id]} size={14} />
                {m.label}
              </span>
              <span className="bh-dot" title={STATUS_LABEL[m.status]} />
            </div>
            <p className="bh-reading">
              <span className="bh-value bh-mono">{m.value ?? '—'}</span> <span className="bh-unit">{m.unit}</span>
            </p>
            <p className="bh-small">{STATUS_LABEL[m.status]}</p>
          </div>
        ))}

        <div className="bh-metric st-normal">
          <div className="bh-metric-head">
            <span className="bh-metric-name ic-activity">
              <Icon name="activity" size={14} />
              Activité
            </span>
          </div>
          <p className="bh-reading">
            <span className="bh-value bh-mono">{data.activity.toUpperCase()}</span>
          </p>
        </div>

        <div className="bh-metric bh-sensor">
          <div className="bh-metric-head">
            <span className="bh-metric-name ic-sensor">
              <Icon name="sensor" size={14} />
              Capteur
            </span>
            <span className="bh-small bh-strong">{data.connected ? 'relié' : 'coupé'}</span>
          </div>
          <button
            type="button"
            className={`bh-toggle ${data.connected ? 'is-on' : 'is-off'}`}
            disabled={busy}
            onClick={onToggleSensor}
          >
            {busy ? '…' : data.connected ? 'Déconnecter' : 'Reconnecter'}
          </button>
        </div>
      </div>
    </section>
  )
}
