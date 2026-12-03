import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type VigilanceState } from '../api'

const TRIALS = 3
const LABEL = { ok: 'Bonne vigilance', degraded: 'Vigilance en baisse', critical: 'Vigilance critique' } as const

type Phase = 'idle' | 'waiting' | 'go' | 'sending'

// Télé-assistance vie: a 3-tap reaction test. Results go to the HQ; a strong slowdown raises an alert.
export function Vigilance() {
  const [state, setState] = useState<VigilanceState | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [times, setTimes] = useState<number[]>([])
  const [error, setError] = useState<string | null>(null)
  const shownAt = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const load = useCallback(() => {
    api.vigilance().then(setState, (e: Error) => setError(e.message))
  }, [])
  useEffect(() => {
    load()
    return () => clearTimeout(timer.current)
  }, [load])

  const arm = () => {
    setPhase('waiting')
    timer.current = setTimeout(
      () => {
        shownAt.current = performance.now()
        setPhase('go')
      },
      1000 + Math.random() * 2000,
    )
  }

  const start = () => {
    setTimes([])
    setError(null)
    arm()
  }

  async function tap() {
    if (phase === 'waiting') {
      clearTimeout(timer.current) // too early: restart this trial
      arm()
      return
    }
    if (phase !== 'go') return
    const next = [...times, Math.round(performance.now() - shownAt.current)]
    setTimes(next)
    if (next.length < TRIALS) {
      arm()
      return
    }
    setPhase('sending')
    try {
      await api.submitVigilance(next.map((ms) => Math.min(5000, Math.max(80, ms))))
      load()
    } catch (e) {
      setError((e as Error).message)
    }
    setPhase('idle')
  }

  const latest = state?.latest
  return (
    <section>
      <h1>Vigilance</h1>
      {latest ? (
        <p className={`card verdict ${latest.status === 'ok' ? 'ok' : 'danger'}`}>
          <span className="big">{latest.score}/100</span> {LABEL[latest.status]} · réaction {latest.median_ms} ms
          (référence {state.baseline_ms} ms)
        </p>
      ) : (
        <p className="muted">Aucun test pour l'instant.</p>
      )}
      {state?.overdue && <p className="warn-text">Test en retard : faites-le maintenant.</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {phase === 'idle' ? (
        <button className="huge" onClick={start}>
          Lancer le test
        </button>
      ) : (
        <button className={`huge target ${phase}`} onClick={tap} disabled={phase === 'sending'}>
          {phase === 'go' ? 'Touchez !' : phase === 'sending' ? 'Envoi…' : 'Attendez le signal…'}
          <small>
            {' '}
            ({times.length}/{TRIALS})
          </small>
        </button>
      )}
    </section>
  )
}
