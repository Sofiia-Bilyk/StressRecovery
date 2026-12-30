// A calm landscape drawn in SVG. Clouds drift and the water moves slowly with
// elapsed phase time, and stay still when reduced motion is requested.
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

function wave(t: number, y: number, amplitude: number, period: number) {
  let d = `M0 ${y}`
  for (let x = 0; x <= 400; x += 10)
    d += ` L${x} ${(y + amplitude * Math.sin((x / period + t) * 2 * Math.PI)).toFixed(1)}`
  return d + ' L400 240 L0 240 Z'
}

export default function NatureScene({elapsed}: {elapsed: number}) {
  const t = still ? 0 : elapsed / 1000
  const drift = (speed: number, start: number) => ((start + t * speed) % 520) - 60
  return <svg viewBox="0 0 400 240" role="img" aria-label="Lake with hills and drifting clouds"
    className="mx-auto max-w-xl rounded-xl" style={{width: "100%", height: "auto"}}>
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#bfe3f2"/>
        <stop offset="1" stopColor="#f3f7ee"/>
      </linearGradient>
      <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#7fb8c9"/>
        <stop offset="1" stopColor="#4d8fa3"/>
      </linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#sky)"/>
    <circle cx="300" cy="62" r="22" fill="#fbe3a5"/>
    {[[4, 20, 40, 1], [2.5, 220, 70, .8], [3.2, 380, 30, .6]].map(([speed, start, y, size], i) =>
      <g key={i} transform={`translate(${drift(speed, start)} ${y}) scale(${size})`} fill="#fff" opacity=".9">
        <ellipse cx="0" cy="0" rx="28" ry="11"/>
        <ellipse cx="18" cy="-7" rx="18" ry="11"/>
        <ellipse cx="-16" cy="-4" rx="14" ry="9"/>
      </g>)}
    <path d="M0 150 Q70 95 150 135 T300 120 T400 138 V170 H0 Z" fill="#9cc28f"/>
    <path d="M0 160 Q90 125 190 152 T400 150 V175 H0 Z" fill="#7aa96f"/>
    <path d={wave(t / 9, 168, 2, 120)} fill="url(#lake)"/>
    <path d={wave(t / 7 + .3, 185, 2.5, 90)} fill="#5f9db0" opacity=".6"/>
    <path d={wave(t / 6 + .6, 205, 3, 70)} fill="#4d8fa3" opacity=".5"/>
  </svg>
}
