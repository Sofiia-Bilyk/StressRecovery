import { useEffect, useId, useState } from 'react'

import type { Study } from '../types/study'
import type { Session } from '../types/session'
import type { Signal } from '../types/signal'

import {
  getStudySessions,
  getSessionSignals,
} from '../storage/recordingRepository'

import RecordingSummary from '../components/dashboard/RecordingSummary'
import SignalTable from '../components/dashboard/SignalTable'
import SignalChart from '../components/dashboard/SignalChart'
import PhaseTimeline from '../components/dashboard/PhaseTimeline'

interface AnalyticsDashboardProps {
  study: Study
  onChangeStudy: () => void
}

const tabs = ['Overview', 'Signal Analysis', 'Recovery Analysis', 'Comparisons']

const selectStyle = `
  mt-2 w-full rounded-lg border border-border
  bg-background px-3 py-2 text-sm
`

export default function AnalyticsDashboard({
  study,
  onChangeStudy,
}: AnalyticsDashboardProps) {
  const [activeTab, setActiveTab] = useState('Overview')
  const [sessions, setSessions] = useState<Session[]>([])
  const [participantId, setParticipantId] = useState(
    study.participants[0]?.id ?? ''
  )
  const [sessionId, setSessionId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    getStudySessions(study.id)
      .then((records) => {
        if (active) setSessions(records)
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
                Session {index + 1}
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
      ) : !selectedSession ? (
        <p className="py-10 text-sm text-muted">
          No recorded sessions available for this participant.
        </p>
      ) : activeTab === 'Overview' ? (
        <SessionOverview
          key={selectedSession.id}
          session={selectedSession}
          participantCount={study.participants.length}
        />
      ) : (
        <p className="py-10 text-sm text-muted">
          {activeTab} is under development.
        </p>
      )}
    </div>
  )
}

function SessionOverview({
  session,
  participantCount,
}: {
  session: Session
  participantCount: number
}) {
  const [signals, setSignals] = useState<Signal[]>([])
  const groupId = useId()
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

  const chartSignals = (['HR', 'EDA'] as const)
    .map((type) =>
      signals.find(
        (signal) => signal.type === type && !signal.isProcessed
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
      {chartSignals.map((signal) => (
        <SignalChart
          key={signal.type}
          signal={signal}
          durationMs={session.durationMs}
          groupId={groupId}
        />
      ))}
      <SignalTable signals={signals} />
      <PhaseTimeline session={session} />
    </>
  )
}
