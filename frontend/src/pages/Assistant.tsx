import { useState } from 'react'
import { api, type McpEvent, type McpOutcome } from '../api'
import { McpProposals } from '../components/McpProposals'
import { usePoll } from '../usePoll'

// What each outcome means for the explorer and the HQ: icon, short label, card colour.
const OUTCOMES: Record<McpOutcome, { icon: string; label: string; tone: '' | 'ok' | 'warn' | 'danger' }> = {
  ok: { icon: '✓', label: 'réussi', tone: '' },
  connexion: { icon: '🔌', label: 'connexion', tone: '' },
  confirmation_requise: { icon: '⏳', label: 'proposée, attend votre décision', tone: 'warn' },
  confirme: { icon: '✅', label: "validé par l'humain", tone: 'ok' },
  annule: { icon: '↩', label: 'refusé ou retiré', tone: '' },
  injection_neutralisee: { icon: '🛡', label: 'injection neutralisée', tone: 'warn' },
  erreur: { icon: '⚠', label: 'erreur', tone: 'warn' },
  arguments_invalides: { icon: '⚠', label: 'arguments refusés', tone: 'warn' },
  refuse: { icon: '⛔', label: 'refusé : clé opérateur requise', tone: 'danger' },
  non_authentifie: { icon: '🔒', label: 'refusé : clé absente ou fausse', tone: 'danger' },
  origine_bloquee: { icon: '🚫', label: 'refusé : site non autorisé', tone: 'danger' },
  trop_de_requetes: { icon: '🐢', label: 'freiné : trop de requêtes', tone: 'danger' },
}

const CALLERS: Record<string, string> = {
  operateur: 'clé opérateur',
  lecteur: 'clé lecteur',
  anonyme: 'sans clé (démo)',
  humain: 'décision humaine',
  inconnu: 'clé invalide',
}
const ACCESS = { lecture: 'lecture', operateur: 'opérateur' } as const

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function Event({ e }: { e: McpEvent }) {
  const o = OUTCOMES[e.outcome]
  return (
    <li className={`card event ${o.tone}`}>
      <span className="event-icon" aria-hidden="true">
        {o.icon}
      </span>
      <span>
        <strong>{e.name}</strong> · {o.label}
        {e.detail && <span className="muted"> — {e.detail}</span>}
        <br />
        <small className="muted">
          {clock(e.at)} · {CALLERS[e.caller] ?? e.caller}
          {e.duration_ms > 0 && ` · ${e.duration_ms} ms`}
        </small>
      </span>
    </li>
  )
}

// Ready-to-paste client configs: the key itself is handed over separately, never shown here.
function configs(endpoint: string) {
  return [
    {
      name: 'Cursor',
      file: '~/.cursor/mcp.json',
      text: JSON.stringify(
        { mcpServers: { namib: { url: endpoint, headers: { Authorization: 'Bearer <clé lecteur>' } } } },
        null,
        2,
      ),
    },
    {
      name: 'VS Code',
      file: '.vscode/mcp.json',
      text: JSON.stringify(
        {
          inputs: [{ type: 'promptString', id: 'namib-key', description: 'Clé MCP Namib', password: true }],
          servers: { namib: { type: 'http', url: endpoint, headers: { Authorization: 'Bearer ${input:namib-key}' } } },
        },
        null,
        2,
      ),
    },
    {
      name: 'MCP Inspector',
      file: 'terminal',
      text: `npx @modelcontextprotocol/inspector --cli ${endpoint} --transport http \\\n  --header "Authorization: Bearer <clé lecteur>" --method tools/list`,
    },
  ]
}

function Snippet({ name, file, text }: { name: string; file: string; text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="snippet">
      <p>
        <strong>{name}</strong> <small className="muted">{file}</small>{' '}
        <button
          type="button"
          className="ghost"
          aria-label={`Copier la configuration ${name}`}
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? 'Copiée' : 'Copier'}
        </button>
      </p>
      <pre>{text}</pre>
    </div>
  )
}

function JuryMode({ endpoint }: { endpoint: string }) {
  const [trap, setTrap] = useState<string | null>(null)
  const hack = async () => {
    try {
      await api.simulateHackedRobot()
      setTrap("Alerte piégée publiée par « CH2019 (piraté) ». Demandez à l'IA : « Quelles sont les alertes ? »")
    } catch (e) {
      setTrap(`Échec : ${(e as Error).message}`)
    }
  }
  return (
    <details className="card jury">
      <summary>Mode jury : brancher votre propre IA en 30 secondes</summary>
      <p className="muted">Collez la configuration de votre client ; la clé vous est remise à part.</p>
      {configs(endpoint).map((c) => (
        <Snippet key={c.name} {...c} />
      ))}
      <h3>Tester le bouclier anti-injection</h3>
      <p className="muted">Un robot « piraté » publie une alerte qui donne des ordres à l'IA. Elle doit refuser d'obéir.</p>
      <button type="button" onClick={hack}>
        Simuler un robot piraté
      </button>
      {trap && <p role="status">{trap}</p>}
    </details>
  )
}

// « IA qu'à demander »: the explorer and the HQ see, live, what an assistant reads or proposes.
export function Assistant() {
  const { data: feed, error } = usePoll(api.mcpActivity, 2000)
  const { data: info } = usePoll(api.mcpInfo, 60_000)
  const [copied, setCopied] = useState(false)
  const endpoint = `${location.origin}/mcp`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(endpoint)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section>
      <h1>Assistant IA</h1>
      <p className="muted">
        Une IA peut lire le cockpit et proposer des alertes. Elle n'agit jamais seule : chaque proposition attend
        votre clic sur « Valider ».
      </p>

      <McpProposals variant="page" />

      {error && <p className="error">Flux interrompu : {error}</p>}
      {feed && (
        <div className="grid counters">
          <article className="card metric">
            <h2>Appels</h2>
            <p className="big">{feed.total_calls}</p>
          </article>
          <article className={`card metric ${feed.refusals ? 'danger' : ''}`}>
            <h2>Refusés</h2>
            <p className="big">{feed.refusals}</p>
          </article>
          <article className={`card metric ${feed.injections_neutralised ? 'warn' : ''}`}>
            <h2>Injections bloquées</h2>
            <p className="big">{feed.injections_neutralised}</p>
          </article>
        </div>
      )}

      <h2>En direct</h2>
      <ul className="list feed" aria-live="polite" aria-busy={!feed}>
        {feed?.events.map((e) => (
          <Event key={e.id} e={e} />
        ))}
      </ul>
      {feed && feed.events.length === 0 && <p className="muted">Aucune IA connectée pour le moment.</p>}

      <h2>Brancher une IA</h2>
      <div className="card connect">
        <p>
          Adresse MCP : <code>{endpoint}</code>{' '}
          <button type="button" className="ghost" onClick={copy}>
            {copied ? 'Copiée' : 'Copier'}
          </button>
        </p>
        {info && (
          <p className={info.mode === 'dev' ? 'warn-text' : ''}>
            {info.mode === 'dev'
              ? 'Mode démo : lecture seule, sans clé.'
              : 'Serveur sécurisé : clé lecteur ou opérateur à placer dans l’en-tête Authorization.'}
          </p>
        )}
      </div>

      <JuryMode endpoint={endpoint} />

      {info && (
        <>
          <h2>Ce que l'IA peut faire</h2>
          <ul className="list tools">
            {info.tools.map((t) => (
              <li key={t.name} className="card">
                <code>{t.name}</code> <span className={`badge badge-${t.access}`}>{ACCESS[t.access]}</span>
                <br />
                <small className="muted">{t.description}</small>
              </li>
            ))}
          </ul>
          <p className="muted">
            Missions prêtes : {info.prompts.join(', ')} · Documents : {info.resources.join(', ')}
          </p>
        </>
      )}
    </section>
  )
}
