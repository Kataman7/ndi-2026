import { useState } from 'react'
import { api, type JuryKey, type SelfTest } from '../../api'
import { getPin, setPin as rememberPin } from '../../pin'
import { usePoll } from '../../usePoll'

function explain(error: unknown, conflict = 'Déjà 10 clés jury actives : révoquez-les d’abord.'): string {
  const msg = (error as Error).message
  if (msg.startsWith('HTTP 403')) return 'Refusé : code PIN du cockpit incorrect.'
  if (msg.startsWith('HTTP 409')) return conflict
  if (msg.startsWith('HTTP 429')) return 'Trop de codes faux : contrôles bloqués 5 minutes.'
  if (msg.startsWith('HTTP 503')) return 'Indisponible : configurez un code PIN distinct sur le serveur.'
  return `Échec : ${msg}`
}

const hour = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

// What only a person can do: cut every assistant off, hand a temporary key to a jury member,
// and check that nobody rewrote the log.
export function HumanControls({
  linkActive,
  juryKeys,
  endpoint,
  onChange,
}: {
  linkActive: boolean
  juryKeys: number
  endpoint: string
  onChange: () => void
}) {
  const { data: seal } = usePoll(api.mcpSeal, 5000)
  const [pin, setPin] = useState(getPin)
  const [message, setMessage] = useState<string | null>(null)
  const [jury, setJury] = useState<JuryKey | null>(null)
  const [copied, setCopied] = useState(false)
  const [audit, setAudit] = useState<SelfTest | null>(null)

  const run = async (action: () => Promise<string>, conflict?: string) => {
    try {
      setMessage(await action())
    } catch (e) {
      setMessage(explain(e, conflict))
    } finally {
      onChange()
    }
  }

  const toggleLink = () =>
    run(async () => {
      await api.setMcpLink(!linkActive, pin)
      return linkActive ? 'Liaison coupée : plus aucune IA ne peut joindre le site.' : 'Liaison rétablie.'
    })

  const createKey = () =>
    run(async () => {
      const created = await api.createJuryKey(pin)
      setJury(created)
      setCopied(false)
      return `Clé jury créée, valable jusqu’à ${hour(created.expires_at)}. Elle ne sera plus affichée ensuite.`
    })

  const revoke = () =>
    run(async () => {
      const { revoked } = await api.revokeJuryKeys(pin)
      setJury(null)
      return revoked === 1 ? '1 clé jury révoquée.' : `${revoked} clés jury révoquées.`
    })

  const selfTest = () =>
    run(async () => {
      setAudit(null)
      const result = await api.selfTest(pin)
      setAudit(result)
      return result.held === result.total
        ? `${result.held} attaques lancées, ${result.held} repoussées.`
        : `Attention : ${result.total - result.held} défense(s) n’ont pas tenu.`
    })

  const replay = () =>
    run(async () => {
      await api.replayDemo(pin)
      return 'Rediffusion lancée : suivez la piste. À la fin, validez la proposition de l’IA.'
    }, 'Une rediffusion est déjà en cours.')

  const config = jury
    ? JSON.stringify({ mcpServers: { namib: { url: endpoint, headers: { Authorization: `Bearer ${jury.key}` } } } }, null, 2)
    : ''

  return (
    <section className="controls" aria-labelledby="ia-controle">
      <h2 id="ia-controle">Contrôle humain</h2>
      <label className="inline">
        Code PIN du cockpit
        <input
          type="password"
          autoComplete="off"
          value={pin}
          onInput={(e) => {
            rememberPin((e.target as HTMLInputElement).value)
            setPin(getPin())
          }}
        />
      </label>

      <div className="control-row">
        <div>
          <strong>{linkActive ? 'Liaison IA ouverte' : 'Liaison IA coupée'}</strong>
          <p className="muted">
            {linkActive
              ? 'En cas de doute, coupez : toute demande d’IA sera refusée.'
              : 'Aucune IA ne peut joindre le site tant que vous ne rétablissez pas la liaison.'}
          </p>
        </div>
        <button type="button" className={linkActive ? 'danger-button' : ''} onClick={toggleLink}>
          {linkActive ? 'Couper la liaison IA' : 'Rétablir la liaison'}
        </button>
      </div>

      <div className="control-row">
        <div>
          <strong>Clés jury</strong>
          <p className="muted">
            Lecture seule, valables 30 minutes. {juryKeys === 1 ? '1 clé active.' : `${juryKeys} clés actives.`}
          </p>
        </div>
        <div className="actions">
          <button type="button" onClick={createKey}>
            Créer une clé jury
          </button>
          {juryKeys > 0 && (
            <button type="button" className="ghost" onClick={revoke}>
              Tout révoquer
            </button>
          )}
        </div>
      </div>
      {jury && (
        <div className="jury-key">
          <p>
            <code>{jury.key}</code>
          </p>
          <pre>{config}</pre>
          <button
            type="button"
            className="ghost"
            onClick={() =>
              navigator.clipboard.writeText(config).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? 'Configuration copiée' : 'Copier la configuration avec cette clé'}
          </button>
        </div>
      )}

      <div className="control-row">
        <div>
          <strong>Audit des défenses</strong>
          <p className="muted">Le serveur lance 13 attaques réelles contre lui-même et montre ce qui tient.</p>
        </div>
        <button type="button" onClick={selfTest}>
          Tester les défenses
        </button>
      </div>
      {audit && (
        <ol className="audit" aria-label="Résultat de l'audit des défenses">
          {audit.checks.map((c, i) => (
            <li key={c.attack} className={c.held ? 'held' : 'failed'} style={{ animationDelay: `${i * 90}ms` }}>
              <span className="audit-mark" aria-hidden="true">
                {c.held ? '✓' : '✗'}
              </span>
              <span>
                <strong>{c.attack}</strong>
                <br />
                <small>{c.held ? c.defence : 'défense en échec'}</small>
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="control-row">
        <div>
          <strong>Rediffusion de la démo</strong>
          <p className="muted">Le serveur rejoue le scénario du jury en 20 secondes, par le vrai code, marqué « rediffusion ».</p>
        </div>
        <button type="button" onClick={replay}>
          Rejouer la démo
        </button>
      </div>

      {message && <p role="status">{message}</p>}

      {seal && (
        <p className={`seal ${seal.intact ? 'is-intact' : 'is-broken'}`}>
          {seal.intact
            ? `Journal scellé : ${seal.checked} événements vérifiés, aucun n’a été modifié (sceau ${seal.head}).`
            : `Journal altéré : la chaîne est rompue${seal.broken_at && seal.broken_at > 0 ? ` à l’événement ${seal.broken_at}` : ''}.`}{' '}
          <a href="/api/mcp/activity/export" download>
            Télécharger le journal scellé
          </a>
        </p>
      )}
    </section>
  )
}
