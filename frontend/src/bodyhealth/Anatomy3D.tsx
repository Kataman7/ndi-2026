import { ATTRIBUTION } from 'open-anatomy-3d'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BodyRisk, BodyZone, MetricStatus } from '../api'
import { DEFAULT_LAYERS, LAYER_LABEL, SYSTEMS, hasWebGL, highlightsFor } from './anatomy'
import type { AnatomyScene } from './AnatomyScene'
import { BodyMap, ZoneLegend } from './BodyMap'
import { RISK_LABEL } from './labels'

type Props = { zones: Partial<Record<BodyZone, MetricStatus>>; risk: BodyRisk }

const WHOLE_BODY = {
  warning: { title: 'Alerte corps entier', detail: 'Chaleur ou hydratation hors des plages de référence.' },
  critical: { title: 'Alerte corps entier critique', detail: 'Agir maintenant : voir la conduite à tenir.' },
}

// BodyGuard's centre stage: the open-anatomy-3d body, orbit / zoom / pan, alerted structures pulsing.
// The three.js code and the 7.6 MB model only load here; without WebGL the 2D body takes over.
export function Anatomy3D({ zones, risk }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<AnatomyScene | null>(null)
  const [webgl] = useState(hasWebGL)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [progress, setProgress] = useState(0)
  const [hovered, setHovered] = useState<string | null>(null)
  const [layers, setLayers] = useState(DEFAULT_LAYERS)
  const zoneKey = JSON.stringify(zones) // polled every 2 s: only react to real changes
  const highlight = useMemo(() => highlightsFor(zones), [zoneKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!webgl || !host.current) return
    const el = host.current
    let alive = true
    import('./AnatomyScene').then(
      ({ AnatomyScene }) => {
        if (!alive) return
        scene.current = new AnatomyScene(el, {
          onProgress: setProgress,
          onReady: () => setPhase('ready'),
          onError: () => setPhase('error'),
          onHover: setHovered,
        })
        setPhase('loading')
      },
      () => alive && setPhase('error'),
    )
    return () => {
      alive = false
      scene.current?.dispose()
      scene.current = null
    }
  }, [webgl])

  useEffect(() => {
    scene.current?.update(layers, highlight)
  }, [layers, highlight, phase])

  if (!webgl || phase === 'error') return <BodyMap zones={zones} risk={risk} />

  return (
    <div className={`bh-stage bh-stage-3d risk-${risk}`}>
      <div className="bh-layers" role="group" aria-label="Systèmes anatomiques">
        {SYSTEMS.map((s) => (
          <button
            key={s}
            type="button"
            className={`bh-layer sys-${s}`}
            aria-pressed={layers[s]}
            onClick={() => setLayers({ ...layers, [s]: !layers[s] })}
          >
            <span className="bh-dot" />
            {LAYER_LABEL[s]}
          </button>
        ))}
        <span className={`bh-badge risk-${risk}`}>{RISK_LABEL[risk]}</span>
      </div>

      <div className="bh-canvas" ref={host}>
        {highlight.wholeBody && (
          <div className={`bh-systemic risk-${highlight.wholeBody}`}>
            <span className="bh-dot" />
            <span>
              <strong className="bh-caps">{WHOLE_BODY[highlight.wholeBody].title}</strong>
              <span className="bh-block">{WHOLE_BODY[highlight.wholeBody].detail}</span>
            </span>
          </div>
        )}
        {phase === 'loading' && (
          <div className="bh-3d-loading" role="status">
            <span className="bh-bar">
              <span style={{ width: `${progress}%` }} />
            </span>
            Chargement de l'anatomie 3D… {progress} %
          </div>
        )}
        {hovered && (
          <div className="bh-hover-tag" aria-live="polite">
            {hovered}
          </div>
        )}
        <button type="button" className="bh-chip bh-recenter" onClick={() => scene.current?.resetView()}>
          Recentrer
        </button>
      </div>

      <ZoneLegend zones={zones} />
      <p className="bh-credit">{ATTRIBUTION}</p>
    </div>
  )
}
