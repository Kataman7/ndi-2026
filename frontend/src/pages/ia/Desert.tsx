import type { CSSProperties } from 'react'
import type { Snapshot } from '../../api'
import { skyBody } from './scene'

// The Namib at the top of the page, alive with the mission's data: the sun (or the moon)
// where it stands now in Sesriem, sand blowing at the measured wind speed, a sandstorm when
// the sensors report one, the explorer walking or resting at camp with QrX16, and CH2019 on
// patrol (red eye and a snake when it detects one). Decorative: the same facts are in text.

function Saguaro({ x, base, height, flip = false }: { x: number; base: number; height: number; flip?: boolean }) {
  const top = base - height
  const s = flip ? -1 : 1
  const armA = base - height * 0.45
  const armB = base - height * 0.62
  return (
    <g className="cactus">
      <path d={`M${x} ${base} V${top}`} strokeWidth={height * 0.17} />
      <path d={`M${x - 8 * s} ${armA} h${-22 * s} q${-10 * s} 0 ${-10 * s} -12 v${-height * 0.22}`} strokeWidth={height * 0.11} />
      <path d={`M${x + 8 * s} ${armB} h${18 * s} q${9 * s} 0 ${9 * s} -11 v${-height * 0.16}`} strokeWidth={height * 0.1} />
      <path className="cactus-shine" d={`M${x - height * 0.03} ${base - 8} V${top + 10}`} />
    </g>
  )
}

function Explorer() {
  return (
    <g className="explorer">
      <path className="leg leg-l" d="M-3 -16 L-4 0" />
      <path className="leg leg-r" d="M3 -16 L4 0" />
      <rect className="pack" x="-12" y="-33" width="7" height="15" rx="2" />
      <rect className="jacket" x="-7" y="-35" width="14" height="20" rx="4" />
      <circle className="face" cy="-41" r="5" />
      <path className="hat" d="M-9 -44 h18 M-5 -44 q5 -8 10 0 z" />
    </g>
  )
}

function Rover() {
  return (
    <g className="rover">
      <path className="antenna" d="M15 -22 V-40" />
      <circle className="beacon" cx="15" cy="-41" r="2.2" />
      <rect className="cargo" x="-15" y="-31" width="23" height="10" rx="2" />
      <rect className="hull" x="-25" y="-23" width="50" height="13" rx="3" />
      <g transform="translate(-15 -7)">
        <g className="wheel">
          <circle r="7.5" />
          <path d="M-5 0 H5 M0 -5 V5" />
        </g>
      </g>
      <g transform="translate(15 -7)">
        <g className="wheel">
          <circle r="7.5" />
          <path d="M-5 0 H5 M0 -5 V5" />
        </g>
      </g>
    </g>
  )
}

function Scout({ alert }: { alert: boolean }) {
  return (
    <g className={`scout${alert ? ' is-alert' : ''}`}>
      <path className="mast" d="M0 -13 V-40" />
      <rect className="camera" x="-6" y="-48" width="12" height="9" rx="2" />
      <circle className="eye" cx="0" cy="-43.5" r="2.4" />
      <rect className="hull" x="-13" y="-15" width="26" height="8" rx="2" />
      <circle className="tyre" cx="-8" cy="-4" r="4.5" />
      <circle className="tyre" cx="8" cy="-4" r="4.5" />
    </g>
  )
}

const STREAKS = [
  { y: 282, len: 120, delay: 0 },
  { y: 292, len: 80, delay: -0.6 },
  { y: 306, len: 150, delay: -1.3 },
  { y: 314, len: 90, delay: -0.2 },
  { y: 300, len: 130, delay: -1.8 },
  { y: 322, len: 70, delay: -0.9 },
  { y: 341, len: 110, delay: -2.4 },
  { y: 356, len: 90, delay: -1.5 },
]

const STARS = [
  [140, 60, 1.6],
  [310, 110, 1.2],
  [520, 45, 1.8],
  [700, 95, 1.2],
  [860, 30, 1.4],
  [1080, 55, 1.6],
  [1150, 140, 1.1],
  [420, 150, 1],
]

export function Desert({ hour, snap }: { hour: number; snap: Snapshot | null }) {
  const sky = skyBody(hour)
  const walking = snap?.vitals.activity === 'marche'
  const snake = snap?.robots.some((r) => r.id === 'CH2019' && r.status === 'alerte') ?? false
  const storm = snap?.environment.sandstorm ?? false
  const streaks = storm ? [...STREAKS, ...STREAKS.map((s) => ({ ...s, y: s.y - 120, delay: s.delay - 0.5 }))] : STREAKS
  return (
    <svg className="desert" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="desert-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky-top)" />
          <stop offset="1" stopColor="var(--sky-bottom)" />
        </linearGradient>
      </defs>
      <rect width="1200" height="400" fill="url(#desert-sky)" />
      <g className="stars">
        {STARS.map(([cx, cy, r], i) => (
          <circle key={cx} cx={cx} cy={cy} r={r} style={{ animationDelay: `${-i * 0.7}s` }} />
        ))}
        <path className="shooting-star" d="M130 12 l64 14" />
      </g>
      <g className={`sky-body is-${sky.body}`} style={{ transform: `translate(${sky.x}px, ${sky.y}px)` }}>
        <circle className="halo" r="92" />
        <circle className="disc" r="56" />
        {sky.body === 'lune' && (
          <>
            <circle className="crater" cx="-16" cy="-12" r="9" />
            <circle className="crater" cx="18" cy="14" r="6" />
            <circle className="crater" cx="4" cy="-28" r="4" />
          </>
        )}
      </g>
      <g className="birds" transform="translate(700 100)">
        <path d="M0 0 q8 -8 16 0 q8 -8 16 0 M50 -22 q6 -6 12 0 q6 -6 12 0" />
      </g>

 <g className="mirage">
        <path d="M730 228 q40 -5 80 0 t80 0 t80 0" />
      </g>
      <path className="dune-4" d="M0 250 C150 212 300 232 420 216 S700 188 830 222 S1060 236 1200 204 V400 H0Z" />
      <path className="dune-3" d="M0 292 C180 250 360 300 560 270 S900 236 1200 284 V400 H0Z" />
      <g className="ripples">
        <path d="M120 296 q70 -14 140 -2" />
        <path d="M330 288 q60 -10 120 2" />
        <path d="M760 268 q80 -12 160 0" />
        <path d="M980 276 q60 -8 120 4" />
      </g>
      <path className="dune-2" d="M0 330 C220 298 420 346 640 320 S1000 298 1200 334 V400 H0Z" />
      <g className="ripples">
        <path d="M200 334 q90 -12 180 2" />
        <path d="M820 322 q70 -10 140 2" />
      </g>
      <path className="ground" d="M0 368 C300 352 700 378 1200 356 V400 H0Z" />

      <g className="camp" transform="translate(300 366)">
        <path className="tent" d="M-34 0 L0 -40 L34 0 Z" />
        <path className="tent-door" d="M-9 0 L0 -18 L9 0 Z" />
        <path className="pole" d="M0 -40 V-58" />
        <path className="flag" d="M0 -58 L18 -53 L0 -48 Z" />
      </g>
      <ellipse className="rock" cx="150" cy="368" rx="34" ry="14" />
      <ellipse className="rock rock-light" cx="143" cy="362" rx="18" ry="7" />

      <g className={`caravan${walking ? ' is-walking' : ''}`} transform={walking ? 'translate(420 334)' : 'translate(352 368)'}>
        <g className="caravan-move">
          <Explorer />
          <g transform={walking ? 'translate(-62 2)' : 'translate(62 0)'}>
            <Rover />
          </g>
        </g>
      </g>

      <g className="patrol" transform="translate(500 370)">
        <g className="patrol-move">
          <Scout alert={snake} />
          {snake && <path className="snake" d="M26 -2 q6 -6 12 0 t12 0 t12 0 l5 -3" />}
        </g>
      </g>

      <Saguaro x={62} base={372} height={78} />
      <Saguaro x={835} base={366} height={118} />
      <Saguaro x={1105} base={370} height={172} flip />
      <g className="pear">
        <ellipse cx="1010" cy="352" rx="24" ry="30" />
        <ellipse cx="985" cy="322" rx="17" ry="22" transform="rotate(-25 985 322)" />
        <ellipse cx="1036" cy="318" rx="15" ry="20" transform="rotate(20 1036 318)" />
        <circle className="bloom" cx="1036" cy="298" r="5" />
      </g>
      <g className="grass">
        <path d="M215 374 l-6 -18 M219 374 l2 -22 M223 374 l9 -16" />
        <path d="M930 372 l-5 -15 M934 372 l3 -19 M938 372 l8 -13" />
      </g>

      <g className={`wind${storm ? ' is-storm' : ''}`}>
        {storm && <rect className="haze" width="1200" height="400" />}
        {streaks.map((s, i) => (
          <path key={i} d={`M0 ${s.y} h${s.len}`} style={{ animationDelay: `${s.delay}s` } as CSSProperties} />
        ))}
      </g>
    </svg>
  )
}
