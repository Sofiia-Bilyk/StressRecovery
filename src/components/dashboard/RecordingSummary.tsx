import type { Session } from '../../types/session'
import type { Signal } from '../../types/signal'

interface RecordingSummaryProps {
  session: Session
  signals: Signal[]
  participantCount: number
}

function formatDuration(durationMs: number | null) {
  if (durationMs === null) return 'Unknown'

  const totalSeconds = Math.floor(durationMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return `${minutes}m ${seconds}s`
}

export default function RecordingSummary({
  session,
  signals,
  participantCount,
}: RecordingSummaryProps) {
  const metrics = [
    { label: 'Recording duration', value: formatDuration(session.durationMs) },
    { label: 'Available signals', value: signals.length },
    { label: 'Experimental phases', value: session.phases.length },
    { label: 'Study participants', value: participantCount },
  ]

  return (
    <dl className="grid grid-cols-2 gap-6 border-b border-border py-6 lg:grid-cols-4">
      {metrics.map(({ label, value }) => (
        <div key={label}>
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="measurement mt-1 text-2xl font-semibold tracking-tight">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
