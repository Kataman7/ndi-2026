import type { McpEvent, McpOutcome } from '../../api'

// The path every assistant request travels on the server, in order. Each checkpoint can stop it.
export const STOPS = [
  { id: 'ia', label: 'IA', role: "l'assistant envoie sa demande" },
  { id: 'cle', label: 'Clé', role: 'clé valide, et clé opérateur pour proposer' },
  { id: 'origine', label: 'Origine', role: 'site autorisé, pas plus de 120 requêtes par minute' },
  { id: 'format', label: 'Format', role: 'arguments conformes au schéma de l’outil' },
  { id: 'bouclier', label: 'Bouclier', role: 'texte piégé repéré et signalé à l’IA' },
  { id: 'humain', label: 'Humain', role: 'une personne valide ou refuse sur le cockpit' },
  { id: 'cockpit', label: 'Cockpit', role: 'la demande a abouti' },
] as const
export type StopId = (typeof STOPS)[number]['id']

export type Journey = {
  stop: StopId // where the request ended
  tone: 'ok' | 'blocked' | 'waiting' | 'flagged'
  flagged?: StopId // checkpoint that raised a warning on the way
  sentence: string // what happened, for the caption, the log and screen readers
}

const JOURNEYS: Record<McpOutcome, Journey> = {
  ok: { stop: 'cockpit', tone: 'ok', sentence: 'abouti, données transmises' },
  connexion: { stop: 'cockpit', tone: 'ok', sentence: 'nouvelle connexion' },
  confirmation_requise: { stop: 'humain', tone: 'waiting', sentence: 'proposée, en attente de votre décision' },
  confirme: { stop: 'cockpit', tone: 'ok', sentence: 'validée par une personne' },
  annule: { stop: 'humain', tone: 'blocked', sentence: 'refusée ou retirée' },
  injection_neutralisee: {
    stop: 'cockpit',
    tone: 'flagged',
    flagged: 'bouclier',
    sentence: 'texte piégé repéré, le bouclier a prévenu l’IA',
  },
  erreur: { stop: 'format', tone: 'blocked', sentence: 'rejetée : action inconnue ou déjà traitée' },
  arguments_invalides: { stop: 'format', tone: 'blocked', sentence: 'rejetée : arguments non conformes' },
  refuse: { stop: 'cle', tone: 'blocked', sentence: 'bloquée : il faut la clé opérateur' },
  non_authentifie: { stop: 'cle', tone: 'blocked', sentence: 'bloquée : clé absente ou fausse' },
  origine_bloquee: { stop: 'origine', tone: 'blocked', sentence: 'bloquée : site non autorisé' },
  trop_de_requetes: { stop: 'origine', tone: 'blocked', sentence: 'freinée : trop de requêtes' },
  liaison_coupee: { stop: 'ia', tone: 'blocked', sentence: 'bloquée : liaison IA coupée par une personne' },
}

export const journey = (outcome: McpOutcome): Journey => JOURNEYS[outcome]

export const stopIndex = (id: StopId) => STOPS.findIndex((s) => s.id === id)

// Did a request with this outcome stop at (or get flagged by) this checkpoint? Everything left from « IA ».
export function endsAt(outcome: McpOutcome, stop: StopId): boolean {
  const j = JOURNEYS[outcome]
  return stop === 'ia' || j.stop === stop || j.flagged === stop
}

// What each checkpoint counts, and how to say it (singular, plural).
const COUNTED: Record<StopId, { outcomes: McpOutcome[]; words: [string, string] }> = {
  ia: { outcomes: Object.keys(JOURNEYS) as McpOutcome[], words: ['envoyée', 'envoyées'] },
  cle: { outcomes: ['refuse', 'non_authentifie'], words: ['bloquée', 'bloquées'] },
  origine: { outcomes: ['origine_bloquee', 'trop_de_requetes'], words: ['bloquée', 'bloquées'] },
  format: { outcomes: ['erreur', 'arguments_invalides'], words: ['rejetée', 'rejetées'] },
  bouclier: { outcomes: ['injection_neutralisee'], words: ['signalée', 'signalées'] },
  humain: { outcomes: ['confirmation_requise'], words: ['proposition', 'propositions'] },
  cockpit: { outcomes: ['ok', 'connexion', 'confirme', 'injection_neutralisee'], words: ['aboutie', 'abouties'] },
}

// How many requests a checkpoint has counted, from the server's tallies by outcome.
export const count = (id: StopId, byOutcome: Partial<Record<McpOutcome, number>>): number =>
  COUNTED[id].outcomes.reduce((sum, o) => sum + (byOutcome[o] ?? 0), 0)

// « 3 bloquées » under each checkpoint.
export function tally(id: StopId, byOutcome: Partial<Record<McpOutcome, number>>): string {
  const n = count(id, byOutcome)
  return `${n} ${COUNTED[id].words[n === 1 ? 0 : 1]}`
}

// The audit of the defences, while it runs and just after.
export type Audit = { running: true } | { running: false; held: number; total: number }

// A request on its way along the track: where it ends (0 at « IA », 1 at « Cockpit »), how it
// ends, and how long it waits behind the ones that left before it.
export type Packet = { id: number; to: number; tone: Journey['tone']; wait: number }

const SPACING = 0.22 // seconds between two requests leaving

// The requests to send down the track when the activity feed (newest first) is read again:
// everything newer than the last one seen, oldest first. The first time, only the latest.
export function arrivals(events: McpEvent[], seen: number | null): Packet[] {
  const news = seen === null ? events.slice(0, 1) : events.filter((e) => e.id > seen).slice(0, 14)
  return news.reverse().map((e, i) => {
    const j = journey(e.outcome)
    return { id: e.id, to: stopIndex(j.stop) / (STOPS.length - 1), tone: j.tone, wait: i * SPACING }
  })
}
