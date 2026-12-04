import type { BodyRisk, BodyZone, Escalation, MetricStatus } from '../api'

// French labels shared by the bodyHealth components.
export const STATUS_LABEL: Record<MetricStatus, string> = {
  normal: 'Normal',
  warning: 'Attention',
  critical: 'Critique',
  unavailable: 'Indisponible',
}
export const RISK_LABEL: Record<BodyRisk, string> = { normal: 'NORMAL', warning: 'ATTENTION', critical: 'CRITIQUE' }
export const ZONE_LABEL: Record<BodyZone, string> = {
  tete: 'Tête',
  coeur: 'Cœur',
  poumons: 'Poumons',
  corps: 'Corps entier',
  bras_g: 'Bras gauche',
  bras_d: 'Bras droit',
  jambe_g: 'Jambe gauche',
  jambe_d: 'Jambe droite',
}
export const ZONES = Object.keys(ZONE_LABEL) as BodyZone[]
export const ESCALATION_LABEL: Record<Escalation['status'], string> = {
  idle: 'Aucune',
  awaiting_confirmation: 'En attente de réponse',
  escalated: 'SOS transmis',
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const coords = (lat: number, lon: number, digits = 4) => `${lat.toFixed(digits)}, ${lon.toFixed(digits)}`
