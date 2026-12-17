import { orderedPhases, type Experiment, type Kind, type Protocol } from './protocol.ts'
import type { PhaseType, Session } from '../types/session'
import type { Signal } from '../types/signal'

const phaseTypes: Record<Kind, PhaseType> = {
  welcome: 'other', debrief: 'other', calibration: 'calibration',
  baseline: 'resting-baseline', arithmetic: 'stress', rating: 'questionnaire',
  questionnaire: 'questionnaire', washout: 'washout', rest: 'recovery', breathing: 'recovery',
}

export function problem(difficulty: Protocol['difficulty'], index: number, random = Math.random) {
  const digit = () => 2 + Math.floor(random() * 7)
  const a = digit(), b = digit(), c = digit()
  const subtract = index % 2 === 1
  const first = difficulty === 'Easy' ? a + 10 : 10 * a + b + 20
  const second = difficulty === 'Hard' ? 10 + c : c
  const extra = difficulty === 'Hard' ? digit() : 0
  return {
    text: first + (subtract ? ' − ' : ' + ') + second + (extra ? ' + ' + extra : ''),
    answer: first + (subtract ? -second : second) + extra,
  }
}

export function breathing(elapsed: number, inhale: number, exhale: number) {
  const t = (elapsed / 1000) % (inhale + exhale)
  const up = t < inhale
  const progress = up ? t / inhale : (t - inhale) / exhale
  return {
    cue: up ? 'Inhale' : 'Exhale',
    seconds: Math.ceil((up ? inhale : inhale + exhale) - t),
    scale: .75 + (up ? -1 : 1) * .25 * Math.cos(Math.PI * progress),
  }
}

export function begin(study: Experiment) {
  const {protocol} = study
  const code = protocol.participantCode || 'P-' + crypto.randomUUID().slice(0,8)
  const participant = study.participants.find(p => p.code === code)
  const startedAt = new Date().toISOString()
  const person = participant ?? {id: crypto.randomUUID(), code, createdAt: startedAt}
  const index = participant ? study.participants.indexOf(participant) : study.participants.length
  const phases = orderedPhases(protocol, index).filter(p =>
    p.kind !== 'calibration' && p.kind !== 'welcome' && p.kind !== 'debrief' &&
    (p.kind !== 'rating' || protocol.measurements.includes('Subjective stress')))
  const session: Session & {protocol: Protocol} = {
    id: crypto.randomUUID(), studyId: study.id, participantId: person.id,
    status: 'in-progress', startedAt, endedAt: null, durationMs: null, isDemo: !!protocol.demo,
    phases: [], events: [], protocol,
    notes: 'Behavioral and self-report only. No physiological recording. Camera calibration skipped.',
  }
  const signals: Signal[] = []
  function sample(type: Signal['type'], unit: string, time: number, value: number) {
    let signal = signals.find(s => s.type === type)
    if (!signal) {
      signal = {
        id: crypto.randomUUID(), sessionId: session.id, type,
        method: type === 'subjective-stress' ? 'self-report' : 'behavioral-task',
        samplingRateHz: null, timestampsMs: [], isProcessed: false,
        channels: [{id: type, name: type, unit, values: []}],
      }
      signals.push(signal)
    }
    signal.timestampsMs.push(time)
    signal.channels[0].values.push(value)
  }
  function event(type: string, timestampMs: number, description: string) {
    session.events.push({id: crypto.randomUUID(), type, timestampMs, description})
  }

  let position = -1, start = 0, trialStart = 0, deadline = 0, trial = 0, cycle = 0
  let task = {text: '', answer: 0}
  let correct = 0, incorrect = 0, missed = 0
  let feedback = ''
  let pausedMs = 0, last = 0
  function nextTrial(now: number) {
    trialStart = now
    deadline = Math.min(now + (protocol.deadline ?? 6) * 1000, start + phases[position].seconds * 1000)
    task = problem(protocol.difficulty, trial++)
    event('problem', now, task.text)
  }
  function advance(now: number) {
    if (position >= 0) session.phases[position].endTimeMs = now
    const p = phases[++position]
    if (!p) {
      session.status = 'completed'
      session.durationMs = now
      session.endedAt = new Date(Date.parse(startedAt) + now + pausedMs).toISOString()
      return
    }
    start = now
    feedback = ''
    const type = phaseTypes[p.kind]
    if (type === 'stress') cycle++
    session.phases.push({
      id: p.id, type, name: p.name, startTimeMs: now, endTimeMs: null,
      cycle: cycle || undefined, conditionId: type === 'recovery' ? p.kind : undefined,
    })
    event('phase', now, p.name)
    if (type === 'stress') {
      trial = 0
      nextTrial(now)
    }
  }

  event('consent', 0, 'Participant chose to start')
  advance(0)
  function update(now: number, input?: number | string[]) {
    const p = phases[position]
    if (!p || !Number.isFinite(now) || now < last) return
    last = now
    const end = start + p.seconds * 1000
    if (p.kind === 'arithmetic' && task.text && (now >= deadline || typeof input === 'number')) {
      const timeout = now >= deadline
      const time = timeout ? deadline : now
      const right = !timeout && input === task.answer
      if (timeout) missed++
      else if (right) correct++
      else incorrect++
      feedback = timeout ? 'Time expired' : right ? 'Correct' : 'Incorrect'
      if (protocol.measurements.includes('Accuracy')) {
        event(timeout ? 'timeout' : 'answer', time, timeout ? feedback : input + ' · ' + feedback)
        sample('accuracy', '%', time, right ? 100 : 0)
      }
      if (!timeout && protocol.measurements.includes('Reaction time')) {
        sample('reaction-time', 'ms', time, time - trialStart)
      }
      if (end - now >= 1000) nextTrial(now)
      else if (now < end) task = {text: '', answer: 0}
    }
    if (p.kind === 'rating' || p.kind === 'questionnaire') {
      if (now >= end) event('missing', end, p.name)
      else if (p.kind === 'rating' && typeof input === 'number' && Number.isInteger(input) && input >= 0 && input <= 10) {
        sample('subjective-stress', '0–10', now, input)
        event('rating', now, String(input))
      } else if (p.kind === 'questionnaire' && Array.isArray(input)) {
        event(input.length ? 'questionnaire' : 'skipped', now, JSON.stringify(input))
      } else return
      advance(now)
    } else if (now >= end) advance(now)
  }

  return {
    update, session, signals, person,
    interruption(at: number, length: number, reason: string) {
      pausedMs += length
      event('interruption', at, reason + ' · ' + Math.round(length) + ' ms')
    },
    view(now: number) {
      const current = phases[position]
      return {
        current, position, count: phases.length, elapsed: now - start,
        remaining: current ? Math.max(0, Math.ceil((start + current.seconds * 1000 - now)/1000)) : 0,
        task: task.text, trialStart, answerSeconds: Math.max(0, deadline - now)/1000, correct, incorrect, missed,
        feedback: now - trialStart < 850 ? feedback : '',
      }
    },
  }
}
