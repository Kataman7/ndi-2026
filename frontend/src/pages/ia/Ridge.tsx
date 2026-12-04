import { useState, type CSSProperties } from 'react'
import type { McpEvent, McpOutcome } from '../../api'
import { arrivals, count, journey, STOPS, stopIndex, tally, type Audit, type Packet, type StopId } from './gates'
import { Icon } from './icons'

const KEPT = 14 // requests kept on the track at once

// The line of defense: the path a request travels on the server, drawn as a dashed track with
// its seven checkpoints, each with its name and what it has counted. Every new request is a
// marker that runs along the track and stops where the server stopped it. Each checkpoint can
// be opened to see what it guards and to filter the logbook.
export function Ridge({
  events,
  byOutcome,
  cut = false,
  selected = null,
  onSelect = () => {},
  waiting = 0,
  audit = null,
}: {
  events: McpEvent[] // the activity of the assistants, newest first
  byOutcome: Partial<Record<McpOutcome, number>>
  cut?: boolean
  selected?: StopId | null
  onSelect?: (stop: StopId | null) => void
  waiting?: number // proposals that wait for a person
  audit?: Audit | null // the audit of the defences, while it runs and just after
}) {
  const latest = events[0] ?? null
  const [flow, setFlow] = useState<{ seen: number | null; packets: Packet[] }>({ seen: null, packets: [] })
  // The feed was read again: the new requests join the ones still on the track.
  if (latest && latest.id !== flow.seen) {
    setFlow({ seen: latest.id, packets: [...flow.packets, ...arrivals(events, flow.seen)].slice(-KEPT) })
  }
  const j = latest ? journey(latest.outcome) : null
  const end = j ? stopIndex(j.stop) : -1
  const open = STOPS.find((s) => s.id === selected)
  return (
    <figure className={`ridge${cut ? ' is-cut' : ''}`}>
      <div className="ridge-track">
        {cut && <span className="ridge-barrier" aria-hidden="true" />}
        {flow.packets.map((p) => (
          <span
            key={p.id}
            className={`ridge-packet tone-${p.tone}`}
            style={{ '--to': p.to, '--wait': `${p.wait}s` } as CSSProperties}
            aria-hidden="true"
          />
        ))}
        <ol className="ridge-stops">
          {STOPS.map((s, i) => {
            const here = j?.stop === s.id ? ` is-${j.tone}` : ''
            const flagged = j?.flagged === s.id ? ' is-flagged' : ''
            const passed = i < end && !flagged ? ' is-passed' : ''
            const chosen = selected === s.id ? ' is-open' : ''
            const asked = s.id === 'humain' && waiting > 0
            return (
              <li key={s.id} className={`ridge-stop${here}${flagged}${passed}${chosen}${asked ? ' is-asked' : ''}`}>
                <button
                  type="button"
                  className="ridge-node"
                  aria-pressed={selected === s.id}
                  aria-label={`Contrôle ${s.label} : ${s.role}${asked ? `, ${waiting} en attente` : ''}`}
                  onClick={() => onSelect(selected === s.id ? null : s.id)}
                >
                  <Icon name={s.id} size={21} />
                  {asked && <em>{waiting}</em>}
                </button>
                <span className="ridge-label">{s.label}</span>
                <span className={`ridge-count${count(s.id, byOutcome) ? ' has-some' : ''}`}>{tally(s.id, byOutcome)}</span>
              </li>
            )
          })}
        </ol>
      </div>
      <figcaption aria-live="polite">
        {audit ? (
          <>
            <strong>Audit des défenses.</strong>{' '}
            {audit.running ? 'Le serveur s’attaque lui-même…' : `${audit.total} attaques lancées, ${audit.held} repoussées.`}
          </>
        ) : cut ? (
          <>
            <strong>Liaison coupée.</strong> Aucune IA ne peut joindre le site tant qu'une personne ne la rétablit
            pas.
          </>
        ) : open ? (
          <>
            <strong>{open.label}</strong> : {open.role}. {tally(open.id, byOutcome)}. Le journal de bord ne montre
            plus que ce contrôle.
          </>
        ) : latest && j ? (
          <>
            Dernière demande, <strong>{latest.name}</strong> : {j.sentence}.
          </>
        ) : (
          "Aucune demande pour l'instant. Branchez une IA pour la voir passer les contrôles."
        )}
      </figcaption>
    </figure>
  )
}
