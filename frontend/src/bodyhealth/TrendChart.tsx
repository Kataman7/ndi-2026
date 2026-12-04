import { useState } from 'react'
import type { BodyHistoryPoint, MetricId } from '../api'
import { clock } from './labels'

const SERIES: { id: MetricId; label: string; color: string }[] = [
  { id: 'heart_rate', label: 'Pouls', color: '#fb7185' },
  { id: 'spo2', label: 'SpO2', color: '#38bdf8' },
  { id: 'body_temp', label: 'Temp.', color: '#fbbf24' },
  { id: 'hydration', label: 'Hydra.', color: '#34d399' },
]
const W = 300
const H = 170
const LEFT = 30
const BOTTOM = 18
const TICKS = 4

// BodyGuard's « Live Trends » line chart, drawn in plain SVG (no charting library).
export function TrendChart({ history }: { history: BodyHistoryPoint[] }) {
  const [shown, setShown] = useState<Record<MetricId, boolean>>({
    heart_rate: true,
    spo2: true,
    body_temp: false,
    hydration: true,
  })
  const visible = SERIES.filter((s) => shown[s.id])
  const all = visible.flatMap((s) => history.flatMap((p) => p.values[s.id] ?? []))
  const lo = all.length ? Math.floor(Math.min(...all) - 2) : 0
  const hi = all.length ? Math.ceil(Math.max(...all) + 2) : 1
  const x = (i: number) => LEFT + (i / Math.max(1, history.length - 1)) * (W - LEFT - 4)
  const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * (H - BOTTOM - 10)

  const line = (id: MetricId) =>
    history
      .map((p, i) => [i, p.values[id]] as const)
      .filter(([, v]) => v !== undefined)
      .map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v as number).toFixed(1)}`)
      .join(' ')

  return (
    <div className="bh-stack">
      <div className="bh-row">
        <span className="bh-small">Flux simulé ({history.length} mesures, toutes les 10 min)</span>
        <span className="bh-row-tight">
          {SERIES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`bh-series ${shown[s.id] ? 'on' : ''}`}
              aria-pressed={shown[s.id]}
              onClick={() => setShown({ ...shown, [s.id]: !shown[s.id] })}
            >
              <span className="bh-dot" style={{ background: s.color }} />
              {s.label}
            </button>
          ))}
        </span>
      </div>
      {history.length < 2 ? (
        <p className="bh-empty">En attente de mesures…</p>
      ) : (
        <svg className="bh-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tendances des constantes">
          {Array.from({ length: TICKS + 1 }, (_, k) => {
            const v = lo + ((hi - lo) * k) / TICKS
            return (
              <g key={k}>
                <line className="bh-gridline" x1={LEFT} x2={W} y1={y(v)} y2={y(v)} />
                <text className="bh-axis" x={LEFT - 4} y={y(v) + 3} textAnchor="end">
                  {Math.round(v)}
                </text>
              </g>
            )
          })}
          {[0, Math.floor((history.length - 1) / 2), history.length - 1].map((i) => (
            <text key={i} className="bh-axis" x={x(i)} y={H - 4} textAnchor="middle">
              {clock(history[i].time)}
            </text>
          ))}
          {visible.map((s) => (
            <path key={s.id} data-series={s.id} d={line(s.id)} fill="none" stroke={s.color} strokeWidth="2" />
          ))}
        </svg>
      )}
    </div>
  )
}
