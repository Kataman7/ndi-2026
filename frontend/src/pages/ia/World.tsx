import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { McpEvent, Snapshot } from '../../api'
import { Desert } from './Desert'
import { stopIndex, STOPS, type StopId } from './gates'
import { Icon } from './icons'
import type { Pins, Stage } from './world/stage'
import { fresh } from './world/trail'

// The scene at the top of the page. Where the browser can draw in 3D, it is a relief model of
// the mission map that a person can turn; everywhere else it is the drawn desert, which also
// shows while the model loads. Decorative either way: the same facts are given in text.

type Props = {
  hour: number
  snap: Snapshot | null
  colours: Record<string, string>
  night: number
  events: McpEvent[] // the activity of the assistants, newest first
  cut: boolean // the AI link is cut
  selected: StopId | null
  onSelect: (stop: StopId | null) => void
}

// The labels pinned on the model, named as on the mission map.
const LABELS = { camp: 'Camp de base', summit: 'Dune Elim', canyon: 'Canyon de Sesriem', explorer: 'Explorateur', rover: 'QrX16', scout: 'CH2019' }

const canModel = () =>
  typeof window !== 'undefined' &&
  'WebGL2RenderingContext' in window &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function World({ hour, snap, colours, night, events, cut, selected, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const held = useRef<{ x: number; y: number } | null>(null)
  const seen = useRef<number | null>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    if (!canModel()) return
    let gone = false
    let watch: ResizeObserver | undefined
    let sight: IntersectionObserver | undefined
    import('./world/stage')
      .then(({ createStage }) => {
        const el = box.current
        if (gone || !el || !canvas.current) return
        const made = createStage(canvas.current, (pins: Pins) => {
          for (const tag of el.querySelectorAll<HTMLElement>('[data-pin]')) {
            const { x, y, seen } = pins[tag.dataset.pin as keyof Pins]
            tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
            tag.hidden = !seen
          }
        })
        stage.current = made
        made.resize(el.clientWidth, el.clientHeight)
        watch = new ResizeObserver(() => made.resize(el.clientWidth, el.clientHeight))
        watch.observe(el)
        sight = new IntersectionObserver(([entry]) => made.rest(!entry.isIntersecting))
        sight.observe(el)
        setLive(true)
      })
      .catch(() => setLive(false)) // no 3D here: the drawn desert stays
    return () => {
      gone = true
      watch?.disconnect()
      sight?.disconnect()
      stage.current?.dispose()
      stage.current = null
    }
  }, [])

  useEffect(() => {
    if (!live) return
    const env = snap?.environment
    stage.current?.show({
      hour,
      colours,
      night,
      storm: env?.sandstorm ?? false,
      wind: env?.wind_kmh ?? 15,
      walking: snap?.vitals.activity === 'marche',
      cut,
    })
  }, [live, hour, colours, night, snap, cut])

  // Every new request of an assistant leaves the relay as a light on the track. On arrival,
  // only the latest one is replayed.
  useEffect(() => {
    if (!live) return
    const news = fresh(events, seen.current)
    seen.current = news.seen
    for (const one of news.signals) stage.current?.signal(one)
  }, [live, events])

  // Choosing a checkpoint flies the eye to it.
  useEffect(() => {
    if (live) stage.current?.focus(selected ? stopIndex(selected) : null)
  }, [live, selected])

  // Drag the ground to turn the model; the sun has its own handle.
  const hold = (e: PointerEvent<HTMLDivElement>) => {
    if (!live || (e.target as Element).closest('.sky-body, .pin-stop')) return
    held.current = { x: e.clientX, y: e.clientY }
  }
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget.getBoundingClientRect()
    if (!held.current) {
      if (el.width > 0) stage.current?.sway(((e.clientX - el.left) / el.width) * 2 - 1)
      return
    }
    stage.current?.turn(e.clientX - held.current.x, held.current.y - e.clientY)
    held.current = { x: e.clientX, y: e.clientY }
  }
  const drop = () => {
    held.current = null
  }

  return (
    <div
      className={`world${live ? ' is-live' : ''}`}
      ref={box}
      onPointerDown={hold}
      onPointerMove={drag}
      onPointerUp={drop}
      onPointerLeave={drop}
    >
      {!live && <Desert hour={hour} snap={snap} />}
      <canvas className="world-canvas" ref={canvas} aria-hidden="true" />
      {live && (
        <div className="pins" aria-hidden="true">
          {Object.entries(LABELS).map(([id, name]) => (
            <span key={id} className={`pin pin-${id}`} data-pin={id} hidden>
              <b>{name}</b>
            </span>
          ))}
          {STOPS.map((s) => (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              className={`pin pin-stop${selected === s.id ? ' is-open' : ''}`}
              data-pin={`stop-${s.id}`}
              hidden
              onClick={() => onSelect(selected === s.id ? null : s.id)}
            >
              <span>
                <Icon name={s.id} size={15} />
              </span>
            </button>
          ))}
          <div className="sky-body sun-handle" data-pin="sun" hidden />
        </div>
      )}
    </div>
  )
}
