/* 3D anatomy, the part the page needs before three.js loads: layers, zone -> structure
   mapping, WebGL detection. No three.js import here, so it stays out of the page chunk;
   the three.js side is anatomyModel.ts, loaded with AnatomyScene.ts. */

import type { BodyZone, MetricStatus } from '../api'

export type Severity = 'warning' | 'critical'
export type Highlight = { keys: Map<string, Severity>; wholeBody: Severity | null }
export type MeshSystem = 'skin' | 'skeleton' | 'muscles' | 'organs' | 'vessels' | 'nerves'
export type Layers = Record<MeshSystem, boolean>

export const LAYER_LABEL: Record<MeshSystem, string> = {
  skin: 'Peau',
  muscles: 'Muscles',
  skeleton: 'Squelette',
  organs: 'Organes',
  vessels: 'Vaisseaux',
  nerves: 'Nerfs',
}
export const SYSTEMS = Object.keys(LAYER_LABEL) as MeshSystem[]
export const DEFAULT_LAYERS: Layers = {
  skin: true,
  muscles: false,
  skeleton: true,
  organs: true,
  vessels: true,
  nerves: true,
}

// Body zone -> model structures (same choices as BodyGuard's incidents). « corps » is the whole-body glow.
export const ZONE_STRUCTURES: Record<Exclude<BodyZone, 'corps'>, string[]> = {
  tete: ['brain'],
  coeur: ['heart'],
  poumons: ['lung_l', 'lung_r'],
  bras_g: ['arteries_arm_l', 'forearm_l'],
  bras_d: ['arteries_arm_r', 'forearm_r'],
  jambe_g: ['shin_muscles_l', 'lower_leg_l'],
  jambe_d: ['shin_muscles_r', 'lower_leg_r'],
}

const SEVERE: Partial<Record<MetricStatus, Severity>> = { warning: 'warning', critical: 'critical' }
const worst = (a: Severity | null | undefined, b: Severity): Severity => (a === 'critical' ? a : b)

export function highlightsFor(zones: Partial<Record<BodyZone, MetricStatus>>): Highlight {
  const keys = new Map<string, Severity>()
  let wholeBody: Severity | null = null
  for (const [zone, status] of Object.entries(zones) as [BodyZone, MetricStatus][]) {
    const severity = SEVERE[status]
    if (!severity) continue
    if (zone === 'corps') {
      wholeBody = worst(wholeBody, severity)
      continue
    }
    for (const key of ZONE_STRUCTURES[zone]) keys.set(key, worst(keys.get(key), severity))
  }
  return { keys, wholeBody }
}

// jsdom and old browsers have no WebGL: the 2D body is shown instead.
export function hasWebGL() {
  if (typeof window === 'undefined' || !('WebGLRenderingContext' in window)) return false
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}
