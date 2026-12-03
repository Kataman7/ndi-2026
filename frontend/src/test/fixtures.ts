import type { Alert, Equipment, ForecastHour, HQSummary, Snapshot, SortieCheck, Task, VigilanceState } from '../api'
import { mockFetch } from './fetch'

export const snapshot: Snapshot = {
  time: '2026-12-03T12:00:00Z',
  environment: { air_temp_c: 46.5, ground_temp_c: 69.2, humidity_pct: 6, wind_kmh: 22, uv_index: 11.8, sandstorm: false },
  position: { lat: -24.7, lon: 15.38, heading_deg: 240, distance_to_camp_km: 5.2, distance_to_helipad_km: 4.1 },
  vitals: { heart_rate_bpm: 118, body_temp_c: 38.2, hydration_pct: 72, spo2_pct: 97, activity: 'marche' },
  robots: [
    { id: 'QrX16', role: 'mule', battery_pct: 58, status: 'ok', detail: "suit l'explorateur" },
    { id: 'CH2019', role: 'garde', battery_pct: 80, status: 'alerte', detail: 'serpent détecté près du camp' },
  ],
}

export const forecast: ForecastHour[] = [
  { time: '2026-12-03T13:00:00Z', air_temp_c: 46.9, wind_kmh: 20, storm_risk_pct: 12 },
  { time: '2026-12-03T14:00:00Z', air_temp_c: 45.1, wind_kmh: 70, storm_risk_pct: 90 },
]

export const alert = (id: number, extra: Partial<Alert> = {}): Alert => ({
  id,
  kind: 'snake',
  severity: 'critical',
  message: `Alerte ${id}`,
  source: 'CH2019',
  created_at: '2026-12-03T12:00:00Z',
  acknowledged: false,
  ...extra,
})

export const tasks: Task[] = [
  { id: 'eau', title: "Vérifier les réserves d'eau", category: 'survie', frequency: 'daily', last_done_at: null, due: true },
  {
    id: 'panneaux',
    title: 'Dépoussiérer les panneaux solaires',
    category: 'materiel',
    frequency: 'daily',
    last_done_at: '2026-12-03T08:00:00Z',
    due: false,
  },
]

export const equipment: Equipment[] = [
  { id: 'radio', name: 'Radio satellite', category: 'communication', weight_kg: 0.9, battery_pct: 95 },
  { id: 'trousse', name: 'Trousse de secours', category: 'securite', weight_kg: 1.2, battery_pct: null },
]

export const sortieReady: SortieCheck = {
  ready: true,
  missing: [],
  low_battery: [],
  water_needed_l: 3,
  water_packed_l: 3,
  total_weight_kg: 5.1,
  max_weight_kg: 25,
  warnings: [],
}

export const vigilanceEmpty: VigilanceState = { latest: null, baseline_ms: 350, overdue: true, history: [] }

export const hq: HQSummary = {
  time: '2026-12-03T12:00:00Z',
  status: 'attention',
  position: snapshot.position,
  vitals: snapshot.vitals,
  vigilance: 'unknown',
  vigilance_overdue: true,
  active_alerts: 1,
  critical_alerts: 0,
  tasks_due: 4,
}

type Reply = { status?: number; body?: unknown }

// A fake backend: answers every route with the fixtures above unless overridden.
export function serveApi(overrides: Record<string, (init?: RequestInit) => Reply> = {}) {
  return mockFetch((url, init) => {
    const method = init?.method ?? 'GET'
    const path = url.split('?')[0]
    const key = `${method} ${path}`
    if (overrides[key]) return overrides[key](init)
    switch (key) {
      case 'GET /api/cockpit':
        return { body: snapshot }
      case 'GET /api/cockpit/forecast':
        return { body: forecast }
      case 'GET /api/alerts':
        return { body: [] }
      case 'GET /api/tasks':
        return { body: tasks }
      case 'GET /api/equipment':
        return { body: equipment }
      case 'GET /api/vigilance':
        return { body: vigilanceEmpty }
      case 'GET /api/hq/summary':
        return { body: hq }
      case 'GET /api/admin/logs':
        return { body: [] }
      case 'GET /api/admin/logs/stats':
        return { body: { total: 0, levels: {}, error_components: {} } }
      default:
        return { status: 404, body: { detail: 'not found' } }
    }
  })
}
