import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Snapshot } from '../../api'
import { Desert } from './Desert'
import type { Stage } from './world/stage'

// The scene at the top of the page. Where the browser can draw in 3D, it is a relief model of
// the mission map that a person can turn; everywhere else it is the drawn desert, which also
// shows while the model loads. Decorative either way: the same facts are given in text.

type Props = { hour: number; snap: Snapshot | null; colours: Record<string, string>; night: number }

const canModel = () =>
  typeof window !== 'undefined' &&
  'WebGL2RenderingContext' in window &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function World({ hour, snap, colours, night }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const held = useRef<{ x: number; y: number } | null>(null)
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
        const made = createStage(canvas.current, ({ x, y, seen }) => {
          el.style.setProperty('--sun-x', `${x.toFixed(1)}px`)
          el.style.setProperty('--sun-y', `${y.toFixed(1)}px`)
          el.classList.toggle('sun-away', !seen)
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
    if (live) stage.current?.show({ hour, colours, night })
  }, [live, hour, colours, night])

  // Drag the ground to turn the model; the sun has its own handle.
  const hold = (e: PointerEvent<HTMLDivElement>) => {
    if (!live || (e.target as Element).closest('.sky-body')) return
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
      {live && <div className="sky-body sun-handle" aria-hidden="true" />}
    </div>
  )
}
