import type { CSSProperties } from 'react'
import type { McpEvent, McpOutcome } from '../../api'
import { journey, STOPS, stopIndex, tally } from './gates'

const at = (i: number) => `${(i / (STOPS.length - 1)) * 100}%`
const atRow = (i: number) => `${((i + 0.5) / STOPS.length) * 100}%` // vertical layout on phones

// The line of defense: the path a request travels on the server. The latest request is
// drawn as a marker that runs along the line and stops where the server stopped it.
export function Ridge({
  latest,
  byOutcome,
  cut = false,
}: {
  latest: McpEvent | null
  byOutcome: Partial<Record<McpOutcome, number>>
  cut?: boolean
}) {
  const j = latest ? journey(latest.outcome) : null
  const end = j ? stopIndex(j.stop) : -1
  return (
    <figure className={`ridge${cut ? ' is-cut' : ''}`}>
      <div className="ridge-track">
        <span className="ridge-line" aria-hidden="true" />
        {cut && (
          <span
            className="ridge-barrier"
            style={{ '--barrier': at(0.5), '--barrier-row': atRow(0.5) } as CSSProperties}
            aria-hidden="true"
          />
        )}
        {latest && j && (
          <span
            key={latest.id}
            className={`ridge-packet tone-${j.tone}`}
            style={{ '--to': at(end), '--to-row': atRow(end) } as CSSProperties}
            aria-hidden="true"
          />
        )}
        <ol className="ridge-stops">
          {STOPS.map((s, i) => {
            const here = j?.stop === s.id ? ` is-${j.tone}` : ''
            const flagged = j?.flagged === s.id ? ' is-flagged' : ''
            const passed = i < end && !flagged ? ' is-passed' : ''
            return (
              <li key={s.id} className={`ridge-stop${here}${flagged}${passed}`} style={{ '--at': at(i) } as CSSProperties}>
                <span className="ridge-node" aria-hidden="true" />
                <span className="ridge-label">{s.label}</span>
                <span className="ridge-count">{tally(s.id, byOutcome)}</span>
                <span className="ridge-role">{s.role}</span>
              </li>
            )
          })}
        </ol>
      </div>
      <figcaption aria-live="polite">
        {cut ? (
          <>
            <strong>Liaison coupée.</strong> Aucune IA ne peut joindre le site tant qu'une personne ne la rétablit
            pas.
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
