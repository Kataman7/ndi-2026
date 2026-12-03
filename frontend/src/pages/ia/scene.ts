// The desert scene follows the mission: the hour in Sesriem (UTC+2), the wind and the
// sandstorms of the cockpit's sensors. Pure functions, so they are easy to test.

export type Phase = 'aube' | 'jour' | 'crepuscule' | 'nuit'

const NAMIBIA_OFFSET_H = 2

// Decimal hour in Namibia (0 to 24) for an ISO instant.
export function namibHour(iso: string): number {
  const d = new Date(iso)
  const h = d.getUTCHours() + NAMIBIA_OFFSET_H + d.getUTCMinutes() / 60
  return ((h % 24) + 24) % 24
}

export function phase(hour: number): Phase {
  if (hour >= 5.5 && hour < 7.5) return 'aube'
  if (hour >= 7.5 && hour < 17.5) return 'jour'
  if (hour >= 17.5 && hour < 19.5) return 'crepuscule'
  return 'nuit'
}

// Where the sun (by day) or the moon (by night) stands in the 1200 × 400 scene. It crosses
// the right half of the sky only, so it never sits behind the title.
export function skyBody(hour: number): { x: number; y: number; body: 'soleil' | 'lune' } {
  const day = hour >= 6 && hour < 19
  const t = day ? (hour - 6) / 13 : ((hour + 5) % 24) / 11 // 0 when it rises, 1 when it sets
  const x = 640 + 480 * t
  const y = 300 - 210 * Math.sin(Math.PI * Math.min(Math.max(t, 0), 1))
  return { x: Math.round(x), y: Math.round(y), body: day ? 'soleil' : 'lune' }
}

// Seconds for a sand streak to cross the scene: faster wind, faster sand.
export function windSeconds(kmh: number): number {
  return Math.round(Math.min(14, Math.max(1.2, 90 / Math.max(kmh, 1))) * 10) / 10
}

export function localTime(hour: number): string {
  const h = Math.floor(hour)
  const m = Math.floor((hour - h) * 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
