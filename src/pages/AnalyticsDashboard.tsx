import {isCameraSignal} from '../types/signal.ts'
import { useEffect, useId, useMemo, useState } from 'react'
import {isPico} from '../lab/pico'

import type { Study } from '../types/study'
import type { PhaseType, Session } from '../types/session'
import type { Signal } from '../types/signal'

import {
  getStudySessions,
  getSessionSignals,
} from '../storage/recordingRepository'

import RecordingSummary from '../components/dashboard/RecordingSummary'
import LabResults from '../components/dashboard/LabResults'
import WebcamQuality from '../components/dashboard/WebcamQuality'
import SignalTable from '../components/dashboard/SignalTable'
import SignalChart from '../components/dashboard/SignalChart'
import PhaseTimeline from '../components/dashboard/PhaseTimeline'
import PhaseStatistics from '../components/dashboard/PhaseStatistics'
import RecoveryAnalysis from '../components/dashboard/RecoveryAnalysis'
import RecoveryWorkspace from '../components/dashboard/RecoveryWorkspace'
import Analysis from '../research/Analysis'
import Compare from '../research/Compare'
import Manage from '../research/Manage'
import Export from '../research/Export'
import {temporaryStudy} from '../storage/temporary'

interface AnalyticsDashboardProps {
  onUpdated:(study:Study)=>void
  study: Study
  onChangeStudy: () => void
}

// Older imports inferred device names from the file layout. Keep stored metadata intact.
function displaySource(signal: Signal) {
  return signal.method === 'wearable' ? {...signal, deviceName: 'Signal recording'} : signal
}

const tabs = ['Overview', 'Signal Analysis', 'Recovery Analysis', 'Comparisons','Manage']

const selectStyle = `
  mt-2 w-full rounded-lg border border-border
  bg-background px-3 py-2 text-sm
`

export default function AnalyticsDashboard({
  onUpdated,
  study,
  onChangeStudy,
}: AnalyticsDashboardProps) {
  const [activeTab, setActiveTab] = useState('Overview')
  const [sessions, setSessions] = useState<Session[]>([])
  const temporary=temporaryStudy(study.id)
  const latest=temporary?.sessions.at(-1)
  const [participantId, setParticipantId] = useState(
    latest?.participantId ?? study.participants[0]?.id ?? ''
  )
  const [sessionId, setSessionId] = useState(latest?.id??'')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    getStudySessions(study.id)
      .then((records) => {
        if (active) setSessions(records.filter(s => !s.isDemo))
      })
      .catch(() => {
        if (active) setError('Unable to load sessions.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [study.id])

  const availableSessions = sessions.filter(
    (session) => session.participantId === participantId
  )

  const selectedSession =
    availableSessions.find((session) => session.id === sessionId) ??
    availableSessions[0]

  return (
    <div className="mx-auto max-w-[1440px]">
      {temporary&&<p className="mb-4 rounded-lg bg-primary-light p-3 text-sm">Temporary results · Reload to clear all Virtual Lab data from this tab. Downloaded files remain on your device.</p>}
      <header>
        <h1 className="text-[28px] font-semibold tracking-tight">
          Analytics Dashboard
        </h1>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{study.name}</p>
          <button
            onClick={onChangeStudy}
            className="text-sm font-medium text-primary hover:underline"
          >
            Change study
          </button>
        </div>
      </header>

      <div className="mt-7 grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Participant
          <select
            value={participantId}
            disabled={!study.participants.length}
            className={selectStyle}
            onChange={(event) => {
              setParticipantId(event.target.value)
              setSessionId('')
            }}
          >
            {!study.participants.length && (
              <option value="">No participants</option>
            )}
            {study.participants.map((participant) => (
              <option key={participant.id} value={participant.id}>
                {participant.code}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm font-medium">
          Session
          <select
            value={selectedSession?.id ?? ''}
            disabled={!availableSessions.length}
            onChange={(event) => setSessionId(event.target.value)}
            className={selectStyle}
          >
            {!availableSessions.length && (
              <option value="">No sessions</option>
            )}
            {availableSessions.map((session, index) => (
              <option key={session.id} value={session.id}>
                Session {index + 1}{study.source==='imported'&&session.notes?' · '+session.notes:''}
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav
        aria-label="Dashboard sections"
        className="mt-8 flex gap-7 overflow-x-auto border-b border-border"
      >
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            aria-pressed={activeTab === tab}
            className={`
              border-b-2 pb-3 text-sm
              font-medium whitespace-nowrap
              transition-colors
              ${activeTab === tab
                ? 'border-primary text-primary'
                : 'border-transparent text-muted hover:text-primary'
              }
            `}
          >
            {tab}
          </button>
        ))}
      </nav>

      {loading ? (
        <p className="py-10 text-sm text-muted">Loading sessions…</p>
      ) : error ? (
        <p role="alert" className="py-10 text-sm text-red-700">{error}</p>
      ) : activeTab==='Manage' ? <Manage study={study} sessions={sessions} update={onUpdated}/>
        : activeTab==='Comparisons' ? <Compare study={study} sessions={sessions}/>
        : !selectedSession ? (
        <p className="py-10 text-sm text-muted">
          No recorded sessions available for this participant.
        </p>
      ) : (
        <SessionOverview
          analysis={activeTab==='Signal Analysis'}
          key={selectedSession.id}
          recoveryOnly={activeTab === 'Recovery Analysis'}
          session={selectedSession}
          participantCount={study.participants.length}
        />
      )}
    </div>
  )
}

const overlayColors: Partial<Record<PhaseType, string>> = {
  'resting-baseline': '#2563EB',
  'working-baseline': '#2563EB',
  stress: '#DC2626',
  recovery: '#059669',
}

function SessionOverview({
  analysis,
  session,
  participantCount,
  recoveryOnly,
}: {
  analysis:boolean
  session: Session
  participantCount: number
  recoveryOnly: boolean
}) {
  const [records, setSignals] = useState<Signal[]>([])
  const signals = useMemo(() => records.map(displaySource), [records])
  const groupId = useId()
  const [resetVersion, setResetVersion] = useState(0)
  const [showPhases, setShowPhases] = useState(true)
  const chartPhases = useMemo(
    () => session.phases.flatMap((phase) => {
      const { startTimeMs, endTimeMs } = phase
      if (endTimeMs === null || endTimeMs <= startTimeMs) return []

      return [{
        name: phase.name,
        startMs: startTimeMs,
        endMs: endTimeMs,
        color: overlayColors[phase.type] ?? '#64748B',
      }]
    }),
    [session.phases]
  )
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    getSessionSignals(session.id)
      .then((records) => {
        if (active) setSignals(records)
      })
      .catch(() => {
        if (active) setError('Unable to load recordings.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [session.id])

  if (loading) {
    return <p className="py-10 text-sm text-muted">Loading recordings…</p>
  }

  if (error) {
    return <p role="alert" className="py-10 text-sm text-red-700">{error}</p>
  }

  if(analysis)return <Analysis signals={signals} session={session}/>
  const webcam=signals.find(s=>isCameraSignal(s) && s.type==='HR')
  const wave=signals.find(s=>isCameraSignal(s) && s.type==='BVP')
  if (recoveryOnly) return <>
    {webcam && <WebcamQuality hr={webcam} wave={wave} signals={signals}/>}
    <LabResults signals={signals} session={session}/>
    <RecoveryWorkspace signals={signals} session={session} />
  </>

  const chartSignals = (
    ['HR', 'EDA', 'TEMP', 'BVP', 'EMG'] as const
  )
    .map((type) =>
      signals.find(
        (signal) => signal.type === type && (!signal.isProcessed || isCameraSignal(signal) || isPico(signal) || signal.channels[0]?.id==='emg-rms')
      )
    )
    .filter((signal) => signal !== undefined)

  return (
    <>
      <RecordingSummary
        session={session}
        signals={signals}
        participantCount={participantCount}
      />
      <Export session={session} signals={records}/>
      <LabResults signals={signals} session={session}/>
      {webcam && <WebcamQuality hr={webcam} wave={wave} signals={signals}/>}
      {chartSignals.length > 0 && chartPhases.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-5 text-sm">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showPhases}
              onChange={(event) => setShowPhases(event.target.checked)}
              className="size-4 accent-primary"
            />
            Show phases
          </label>
          {showPhases && (
            <>
              <span className="flex items-center gap-2">
                <span className="size-3 rounded bg-phase-baseline" />
                Baseline
              </span>
              <span className="flex items-center gap-2">
                <span className="size-3 rounded bg-phase-stress" />
                Stress
              </span>
              <span className="flex items-center gap-2">
                <span className="size-3 rounded bg-phase-recovery" />
                Recovery
              </span>
            </>
          )}
        </div>
      )}
      {chartSignals.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            Ctrl + scroll to zoom · Drag to pan · Double-click to reset
          </p>
          <button
            type="button"
            onClick={() => setResetVersion((value) => value + 1)}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium"
          >
            Reset zoom
          </button>
        </div>
      )}
      {chartSignals.map((signal) => (
        <SignalChart
          key={signal.type}
          signal={signal}
          durationMs={session.durationMs}
          groupId={groupId}
          resetVersion={resetVersion}
          phases={chartPhases}
          showPhases={showPhases}
        />
      ))}
      <SignalTable signals={signals} />
      <PhaseTimeline session={session} />
      <PhaseStatistics signals={chartSignals} session={session} />
      <RecoveryAnalysis signals={chartSignals} session={session} />
    </>
  )
}
