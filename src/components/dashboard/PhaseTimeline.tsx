import type { Session, PhaseType } from '../../types/session'

interface PhaseTimelineProps {
  session: Session
}

const phaseColors: Partial<Record<PhaseType, string>> = {
  'resting-baseline': 'bg-phase-baseline',
  'working-baseline': 'bg-phase-baseline',
  stress: 'bg-phase-stress',
  recovery: 'bg-phase-recovery',
}

export default function PhaseTimeline({ session }: PhaseTimelineProps) {
  const phases = session.phases.filter(
    (phase) =>
      phase.endTimeMs !== null &&
      phase.endTimeMs > phase.startTimeMs
  )

  if (phases.length === 0) return null

  return (
    <section className="mt-8">
      <h2 className="mb-4 text-base font-semibold">Experimental phases</h2>

      <div className="overflow-x-auto">
        <div className="flex min-w-[760px] gap-1 overflow-hidden rounded-lg">
          {phases.map((phase) => {
            const duration = phase.endTimeMs! - phase.startTimeMs

            return (
              <div
                key={phase.id}
                title={phase.name}
                style={{ flex: duration }}
                className={`
                  flex min-w-0 items-center
                  justify-center overflow-hidden
                  py-4 text-xs font-medium
                  ${phaseColors[phase.type] ?? 'bg-surface'}
                `}
              >
                <span
                  className={
                    phase.type === 'resting-baseline'
                      ? 'text-[10px] font-medium'
                      : 'truncate px-1'
                  }
                >
                  {phase.type === 'resting-baseline' ? 'Rest' : phase.name}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {session.notes && (
        <p className="mt-3 text-xs leading-5 text-muted">{session.notes}</p>
      )}
    </section>
  )
}
