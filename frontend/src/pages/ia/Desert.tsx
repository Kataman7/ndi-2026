// The Namib at the top of the page: sky, sun (moon at night), layered dunes with wind
// ripples, saguaros and a prickly pear. Pure SVG, colours come from CSS variables so the
// same scene turns into a desert night in dark mode. Decorative only.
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

export function Desert() {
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
        <circle cx="140" cy="60" r="1.6" />
        <circle cx="310" cy="110" r="1.2" />
        <circle cx="520" cy="45" r="1.8" />
        <circle cx="700" cy="95" r="1.2" />
        <circle cx="1080" cy="55" r="1.6" />
        <circle cx="1150" cy="140" r="1.1" />
      </g>
      <circle className="sun-halo" cx="930" cy="118" r="92" />
      <circle className="sun" cx="930" cy="118" r="56" />
      <path className="birds" d="M780 92 q8 -8 16 0 q8 -8 16 0 M830 70 q6 -6 12 0 q6 -6 12 0" />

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

      <ellipse className="rock" cx="150" cy="368" rx="34" ry="14" />
      <ellipse className="rock rock-light" cx="143" cy="362" rx="18" ry="7" />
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
    </svg>
  )
}
