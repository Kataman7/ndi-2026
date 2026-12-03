import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { api, type McpEvent } from '../api'
import { McpProposals } from '../components/McpProposals'
import { usePoll } from '../usePoll'
import { Desert } from './ia/Desert'
import { HumanControls } from './ia/HumanControls'
import { journey } from './ia/gates'
import './ia/ia.css'
import { Ridge } from './ia/Ridge'
import { localTime, namibHour, phase, windSeconds } from './ia/scene'

const CALLERS: Record<string, string> = {
  operateur: 'clé opérateur',
  lecteur: 'clé lecteur',
  anonyme: 'sans clé, mode démo',
  humain: 'décision humaine',
  autotest: 'audit des défenses',
  jury: 'clé jury',
  rediffusion: 'rediffusion de la démo',
  inconnu: 'clé invalide',
}

// The server describes its tools in English for the assistant; people read them in French.
const TOOLS_FR: Record<string, string> = {
  get_mission_status: 'Lire l’état de la mission : position de l’explorateur, batteries des robots.',
  list_incidents: 'Lister les incidents signalés par les robots.',
  get_incident_evidence: 'Examiner les preuves d’un incident : reçus, doublons, observations distinctes.',
  get_cockpit: 'Lire le désert, la position, les constantes et les robots.',
  get_forecast: 'Lire les prévisions : chaleur, vent, risque de tempête.',
  list_alerts: 'Lire les alertes actives, passées au bouclier.',
  find_safe_window: 'Trouver le prochain créneau sûr pour sortir du camp.',
  check_sortie: 'Vérifier le sac avant une sortie : matériel, batteries, eau.',
  list_tasks: 'Lire les protocoles du jour.',
  hq_summary: 'Lire la synthèse du QG Star Command.',
  get_vigilance: 'Lire la vigilance de l’explorateur (tests de réaction).',
  raise_alert: 'Proposer une alerte, que vous validez ou refusez ici.',
  propose_duplicate_correction: 'Proposer de corriger un incident compté en double, que vous validez ici.',
  action_status: 'Suivre une de ses propositions.',
  cancel_action: 'Retirer une de ses propositions, jamais la valider.',
  search_logs: 'Chercher dans les logs pour diagnostiquer une panne.',
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function LogLine({ e }: { e: McpEvent }) {
  const j = journey(e.outcome)
  const who = CALLERS[e.caller] ?? e.caller
  return (
    <li className={`tone-${j.tone}`}>
      <time dateTime={e.at}>{clock(e.at)}</time>
      <span className="dot" aria-hidden="true" />
      <p>
        <strong>{e.name}</strong> : {j.sentence}
        {e.detail && <> ({e.detail})</>}
        <br />
        <small>
          {who}
          {e.duration_ms > 0 && `, ${e.duration_ms} ms`}
        </small>
      </p>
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

function CopyButton({ text, label, name }: { text: string; label: string; name: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="ghost"
      aria-label={label}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => setCopied(false),
        )
      }
    >
      {copied ? 'Copié' : name}
    </button>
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
      <p className="muted">Collez la configuration de votre client. La clé vous est remise à part.</p>
      {configs(endpoint).map((c) => (
        <div key={c.name} className="snippet">
          <p>
            <strong>{c.name}</strong> <small className="muted">{c.file}</small>{' '}
            <CopyButton text={c.text} label={`Copier la configuration ${c.name}`} name="Copier" />
          </p>
          <pre>{c.text}</pre>
        </div>
      ))}
      <h3>Tester le bouclier</h3>
      <p className="muted">
        Un robot « piraté » publie une alerte qui ordonne à l'IA de tout valider. Elle doit le signaler au lieu
        d'obéir, et de toute façon aucun outil ne lui permet de valider.
      </p>
      <button type="button" onClick={hack}>
        Simuler un robot piraté
      </button>
      {trap && <p role="status">{trap}</p>}
    </details>
  )
}

// The scene's clock: the server's simulated time when known, this device's clock otherwise.
function useNamibHour(serverTime: string | undefined): number {
  const [now, setNow] = useState(() => new Date().toISOString())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toISOString()), 60_000)
    return () => clearInterval(t)
  }, [])
  return namibHour(serverTime ?? now)
}

// « 24 h en 20 s »: runs the scene's clock through a whole day, then hands it back.
function useTimeLapse(realHour: number) {
  const [lapse, setLapse] = useState<number | null>(null)
  const running = lapse !== null
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setLapse((h) => (h === null || h >= 24 ? null : h + 0.12)), 100)
    return () => clearInterval(t)
  }, [running])
  const hour = lapse === null ? realHour : (realHour + lapse) % 24
  return { hour, running, toggle: () => setLapse(running ? null : 0) }
}

// « IA qu'à demander »: every assistant request crosses the line of defense, in plain sight.
export function Assistant() {
  const { data: feed, error } = usePoll(api.mcpActivity, 2000)
  const { data: info, refresh: refreshInfo } = usePoll(api.mcpInfo, 5000)
  const { data: snap } = usePoll(api.cockpit, 10_000)
  const endpoint = `${location.origin}/mcp`
  const { hour, running: lapsing, toggle: toggleLapse } = useTimeLapse(useNamibHour(snap?.time))
  const hero = useRef<HTMLElement>(null)
  // Parallax: the dunes shift in depth with the pointer (off when the device asks for less motion, in CSS).
  const parallax = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width > 0) hero.current?.style.setProperty('--px', String(((e.clientX - box.left) / box.width) * 2 - 1))
  }
  const env = snap?.environment
  const wind = { '--wind-s': `${windSeconds(env?.wind_kmh ?? 15)}s` } as CSSProperties

  return (
    <section className="ia-room" data-phase={phase(hour)} style={wind}>
      <header className="ia-hero" ref={hero} onPointerMove={parallax}>
        <Desert hour={hour} snap={snap} />
        <div className="ia-hero-text">
          <div className="ia-head">
            <h1>Liaison IA</h1>
            {info && (
              <p className={`ia-mode ${info.mode === 'dev' ? 'is-open' : ''}`}>
                {info.mode === 'dev' ? 'Mode démo : lecture seule, sans clé' : 'Serveur sécurisé par clés'}
              </p>
            )}
          </div>
          <ul className="ia-facts" aria-label="Le Namib en ce moment">
            <li>Sesriem, {localTime(hour)}</li>
            {env && <li>{Math.round(env.air_temp_c)} °C</li>}
            {env && <li>Vent {Math.round(env.wind_kmh)} km/h</li>}
            {env?.sandstorm && <li className="is-storm">Tempête de sable</li>}
            {snap && <li>{snap.vitals.activity === 'marche' ? "L'explorateur marche" : "L'explorateur est au camp"}</li>}
          </ul>
          <button type="button" className="ghost lapse" aria-pressed={lapsing} onClick={toggleLapse}>
            {lapsing ? 'Revenir à l’heure réelle' : 'Voir 24 h en 20 s'}
          </button>
          <p className="ia-lede">
            Une IA peut lire le cockpit et proposer des alertes. Chaque demande suit cette piste de contrôles, et
            rien ne s'écrit sans votre clic sur « Valider ».
          </p>
        </div>
      </header>

      <div className="ia-trail">
        {error && <p className="error">Liaison interrompue : {error}</p>}
        <Ridge
          latest={feed?.events[0] ?? null}
          byOutcome={feed?.by_outcome ?? {}}
          cut={info?.link_active === false}
        />
      </div>

      <McpProposals variant="page" />

      <HumanControls
        linkActive={info?.link_active ?? true}
        juryKeys={info?.jury_keys_active ?? 0}
        endpoint={endpoint}
        onChange={refreshInfo}
      />

      <div className="ia-columns">
        <section aria-labelledby="ia-journal">
          <h2 id="ia-journal">Journal</h2>
          <ol className="ia-log" aria-live="polite" aria-busy={!feed}>
            {feed?.events.map((e) => (
              <LogLine key={e.id} e={e} />
            ))}
          </ol>
          {feed && feed.events.length === 0 && <p className="muted">Le journal se remplit dès qu'une IA se connecte.</p>}
        </section>

        <section aria-labelledby="ia-outils">
          <h2 id="ia-outils">Ce que l'IA peut faire</h2>
          {info && (
            <>
              <dl className="ia-tools">
                {info.tools.map((t) => (
                  <div key={t.name}>
                    <dt>
                      <code>{t.name}</code>
                      <span className={`ia-access is-${t.access}`}>
                        {t.access === 'operateur' ? 'clé opérateur' : 'lecture'}
                      </span>
                    </dt>
                    <dd>{TOOLS_FR[t.name] ?? t.description}</dd>
                  </div>
                ))}
              </dl>
              <p className="muted">
                Missions prêtes : {info.prompts.join(', ')}. Documents : {info.resources.join(', ')}.
              </p>
            </>
          )}
        </section>
      </div>

      <h2>Brancher une IA</h2>
      <div className="card connect">
        <p>
          Adresse MCP : <code>{endpoint}</code> <CopyButton text={endpoint} label="Copier l'adresse MCP" name="Copier" />
        </p>
      </div>
      <JuryMode endpoint={endpoint} />
    </section>
  )
}
