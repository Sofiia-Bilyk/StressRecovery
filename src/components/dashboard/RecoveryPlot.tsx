import type { Profile } from '../../analysis/recoveryProfile'
import { formatElapsedTime } from '../../utils/formatElapsedTime'

const colors = ['#0F766E', '#7C3AED', '#B45309', '#BE185D', '#0369A1']

export default function RecoveryPlot({ profile }: { profile: Profile }) {
  const { cycles, band, base } = profile
  const unit = profile.signal.channels[0].unit
  const duration = Math.max(...cycles.map(c => c.rest.duration))
  let low = Infinity, high = -Infinity
  function include(value: number) {
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  if (base.mean !== null) {
    include(base.mean - (band ?? 0))
    include(base.mean + (band ?? 0))
  }
  let points = 0
  cycles.forEach(c => c.rest.windows.forEach(p => {
    if (p.value !== null) {
      include(p.value)
      points++
    }
  }))
  if (!points) return <p className="py-4">No usable recovery windows to plot.</p>
  const pad = (high - low || 1) * 0.08
  low -= pad
  high += pad
  const x = (t: number) => 78 + 788 * t / duration
  const y = (v: number) => 224 - 200 * (v - low) / (high - low)
  const ticks = [0, 1, 2, 3, 4]
  return (
    <figure className="rounded-panel border border-border p-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-3">
        <strong>Recovery trajectories · {unit}</strong>
        <div className="flex flex-wrap gap-4 text-sm">
          {cycles.map((c, i) => (
            <span key={c.cycle} style={{ color: colors[i % colors.length] }}>
              {i % 2 ? '┄' : '━'} Cycle {c.cycle}
            </span>
          ))}
        </div>
      </figcaption>
      <div className="overflow-x-auto">
        <svg viewBox="0 0 900 278" role="img" className="w-full min-w-[600px] text-xs"
          aria-label="Window means aligned at recovery onset. Dots mark the first sustained return.">
          {ticks.map(i => {
            const v = low + (high - low) * i / 4
            return (
              <g key={i} fill="#475569">
                <line x1="78" x2="866" y1={y(v)} y2={y(v)} stroke="#E2E8E8" />
                <text x="68" y={y(v) + 4} textAnchor="end">{Number(v.toPrecision(5))}</text>
                <text x={x(duration * i / 4)} y="246" textAnchor="middle">
                  {formatElapsedTime(duration * i * 250)}
                </text>
              </g>
            )
          })}
          {base.mean !== null && (
            <g>
              {band !== null && <rect x="78" width="788" y={y(base.mean + band)}
                height={y(base.mean - band) - y(base.mean + band)} fill="#DBEAFE" opacity=".6" />}
              <line x1="78" x2="866" y1={y(base.mean)} y2={y(base.mean)}
                stroke="#475569" strokeDasharray="4 4" />
            </g>
          )}
          {cycles.map((c, i) => {
            const color = colors[i % colors.length]
            const path = c.rest.windows.map(({ time, value, span }, j) => {
              if (value === null) return ''
              const move = !j || c.rest.windows[j - 1].value === null
              return (move ? 'M' : 'L') + x(time + span / 2) + ' ' + y(value)
            }).join(' ')
            return (
              <g key={c.cycle}>
                <path d={path} stroke={color} strokeWidth="2" fill="none"
                  strokeDasharray={i % 2 ? '6 3' : undefined} />
                {c.rest.windows.map(({ time, value, span }) => value === null ? null : (
                  <circle key={time} cx={x(time + span / 2)} cy={y(value)}
                    r={time === c.returnSec ? 5 : 1.6} fill={color}>
                    <title>{`${c.recoveryName} · ${time}–${time + span} s · ${value.toFixed(3)} ${unit}`}</title>
                  </circle>
                ))}
              </g>
            )
          })}
          <text x="472" y="270" textAnchor="middle" fill="#475569">Time since recovery began (mm:ss)</text>
        </svg>
      </div>
      <p className="text-xs leading-5 text-slate-600">
        The dashed horizontal line is the baseline mean. Blue shading shows the return band.
        Large dots mark the first window of a sustained return. Gaps indicate excluded windows.
      </p>
    </figure>
  )
}
