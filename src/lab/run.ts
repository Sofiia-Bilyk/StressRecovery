import { activities, orderedPhases, respondedKinds, type Experiment, type Kind, type Protocol } from './protocol.ts'
import type { PhaseType, Session } from '../types/session'
import type { Signal } from '../types/signal'

const phaseTypes: Record<Kind, PhaseType> = {
  welcome: 'other', debrief: 'other', calibration: 'calibration',
  baseline: 'resting-baseline', arithmetic: 'stress', rating: 'questionnaire',
  questionnaire: 'questionnaire', washout: 'washout', rest: 'recovery', breathing: 'recovery',
  stroop: 'stress', nback: 'stress', subtraction: 'stress', speech: 'stress',
  box: 'recovery', muscle: 'recovery', scan: 'recovery', nature: 'recovery',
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

// Ink colors for the color-word task, dark enough to read on white.
export const inks = [['Red', '#b91c1c'], ['Blue', '#1d4ed8'], ['Green', '#15803d'], ['Yellow', '#a16207']] as const

// The word names one color; the participant reports the ink. Harder levels
// show more incongruent words, which slow and disrupt responses.
export function colorWord(difficulty: Protocol['difficulty'], random = Math.random) {
  const conflict = {Easy: .25, Moderate: .5, Hard: .75}[difficulty]
  const word = Math.floor(random() * inks.length)
  const ink = random() < conflict ? (word + 1 + Math.floor(random() * (inks.length - 1))) % inks.length : word
  return {text: inks[word][0].toUpperCase(), answer: ink}
}

export const nback = {
  Easy: {n: 1, interval: 3000},
  Moderate: {n: 2, interval: 2500},
  Hard: {n: 3, interval: 2000},
} as const
const letters = 'BCDFGHJKLMNPQRSTVWXZ'

// About 30% of letters repeat the one shown n letters earlier.
export function nextLetter(history: string[], n: number, random = Math.random) {
  const back = history.length >= n ? history[history.length - n] : undefined
  if (back && random() < .3) return back
  let letter
  do letter = letters[Math.floor(random() * letters.length)]
  while (letter === back)
  return letter
}

// Serial subtraction as in the Trier Social Stress Test, spoken aloud.
export const subtraction = {
  Easy: {step: 7, restart: 30},
  Moderate: {step: 13, restart: 20},
  Hard: {step: 17, restart: 15},
} as const

export const topics = [
  'Why you are the best candidate for your ideal job',
  'Your greatest strength and your greatest weakness',
  'A difficult decision you made and why',
  'Why your field of study matters to society',
]

// Guided recovery scripts. Each step lasts the given seconds and repeats.
export const scripts = {
  muscle: {seconds: 15, tense: 5, steps: [
    'Hands and forearms · make gentle fists',
    'Upper arms · bend your elbows and tighten your arms',
    'Shoulders · raise them toward your ears',
    'Face · squeeze your eyes and press your lips together',
    'Neck · gently press your head back',
    'Stomach · tighten your abdomen',
    'Legs · press your heels down and tighten your thighs',
    'Feet · curl your toes',
  ]},
  scan: {seconds: 20, tense: 0, steps: [
    'Notice your breathing without changing it',
    'Bring your attention to your feet and toes',
    'Move your attention up through your legs',
    'Notice your back and where it meets the chair',
    'Notice your stomach and chest rising and falling',
    'Let your shoulders, arms and hands feel heavy',
    'Notice your neck, jaw and face, and let them soften',
    'Notice your whole body resting here',
  ]},
} as const

export function guide(kind: keyof typeof scripts, elapsed: number) {
  const {seconds, tense, steps} = scripts[kind]
  const t = elapsed / 1000
  const index = Math.floor(t / seconds) % steps.length
  const within = t % seconds
  const tensing = within < tense
  return {
    // While releasing, name the muscle group without the tensing instruction.
    step: tense && !tensing ? steps[index].split(' · ')[0] + ' · let the tension go' : steps[index], index,
    cue: !tense ? '' : tensing ? 'Tense' : 'Release and relax',
    seconds: Math.ceil((tensing ? tense : seconds) - within),
    // Start of the current cue, in ms from the phase start.
    since: 1000 * (Math.floor(t / seconds) * seconds + (tensing ? 0 : tense)),
  }
}

// Equal inhale, hold, exhale and hold. Position runs once round the square.
export function box(elapsed: number, side: number) {
  const t = (elapsed / 1000) % (4 * side)
  const edge = Math.floor(t / side)
  const progress = (t - edge * side) / side
  const corners = [[0, 1], [0, 0], [1, 0], [1, 1], [0, 1]]
  const [x0, y0] = corners[edge], [x1, y1] = corners[edge + 1]
  return {
    cue: ['Inhale', 'Hold', 'Exhale', 'Hold'][edge],
    seconds: Math.ceil(side - (t - edge * side)),
    x: x0 + (x1 - x0) * progress,
    y: y0 + (y1 - y0) * progress,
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
  const phases = activities(protocol, orderedPhases(protocol, index))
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
  let task: {text: string, answer: number, pressed?: number} = {text: '', answer: 0}
  let history: string[] = []
  let count = {from: 0, step: 0, since: 0, next: Infinity}
  let topic = ''
  let cue = -1
  let correct = 0, incorrect = 0, missed = 0
  let feedback = ''
  let pausedMs = 0, last = 0
  function nextTrial(now: number) {
    const {kind, seconds} = phases[position]
    const end = start + seconds * 1000
    trialStart = now
    if (kind === 'nback') {
      const {n, interval} = nback[protocol.difficulty]
      const text = nextLetter(history, n)
      const target = history.length >= n && history[history.length - n] === text
      history.push(text)
      deadline = Math.min(now + interval, end)
      task = {text, answer: Number(target)}
      event('problem', now, text + (target ? ' · match' : ''))
    } else {
      deadline = Math.min(now + (protocol.deadline ?? 6) * 1000, end)
      task = kind === 'stroop' ? colorWord(protocol.difficulty) : problem(protocol.difficulty, trial)
      event('problem', now, kind === 'stroop' ? task.text + ' in ' + inks[task.answer][0].toLowerCase() : task.text)
    }
    trial++
  }
  function restart(now: number) {
    const {step, restart} = subtraction[protocol.difficulty]
    count = {from: 1000 + Math.floor(Math.random() * 9000), step, since: now, next: now + restart * 1000}
    event('prompt', now, (trial++ ? 'Start again from ' : 'Count down from ') + count.from + ' by ' + step)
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
    trial = 0
    cue = -1
    task = {text: '', answer: 0}
    if (respondedKinds.includes(p.kind)) {
      history = []
      nextTrial(now)
    } else if (p.kind === 'subtraction') restart(now)
    else if (p.kind === 'speech') {
      topic = topics[Math.floor(Math.random() * topics.length)]
      event('topic', now, topic)
    }
  }
  function score(time: number, right: boolean, timeout: boolean, label: string) {
    if (protocol.measurements.includes('Accuracy')) {
      event(timeout ? 'timeout' : 'answer', time, label)
      sample('accuracy', '%', time, right ? 100 : 0)
    }
  }

  event('consent', 0, 'Participant chose to start')
  advance(0)
  function update(now: number, input?: number | string[]) {
    const p = phases[position]
    if (!p || !Number.isFinite(now) || now < last) return
    last = now
    const end = start + p.seconds * 1000
    if (p.kind === 'nback' && task.text) {
      if (typeof input === 'number' && task.pressed === undefined) task.pressed = now
      if (now >= deadline) {
        const pressed = task.pressed !== undefined
        const right = pressed === Boolean(task.answer)
        if (right) correct++
        else if (task.answer) missed++
        else incorrect++
        feedback = right ? (pressed ? 'Correct' : '') : task.answer ? 'Missed match' : 'Not a match'
        score(deadline, right, !pressed, (pressed ? 'Match' : 'No response') + ' · ' + (right ? 'Correct' : 'Incorrect'))
        if (pressed && right && protocol.measurements.includes('Reaction time'))
          sample('reaction-time', 'ms', task.pressed!, task.pressed! - trialStart)
        if (end - deadline >= 1000) nextTrial(deadline)
        else task = {text: '', answer: 0}
      }
    }
    if (p.kind === 'subtraction' && now >= count.next && count.next < end - 1000) restart(count.next)
    if (p.kind === 'muscle' || p.kind === 'scan') {
      const g = guide(p.kind, now - start)
      const key = g.index * 2 + Number(g.cue === 'Tense')
      if (key !== cue && now < end) {
        cue = key
        event('cue', start + g.since, (g.cue ? g.cue + ' · ' : '') + g.step)
      }
    }
    if ((p.kind === 'arithmetic' || p.kind === 'stroop') && task.text && (now >= deadline || typeof input === 'number')) {
      const timeout = now >= deadline
      const time = timeout ? deadline : now
      const right = !timeout && input === task.answer
      if (timeout) missed++
      else if (right) correct++
      else incorrect++
      feedback = timeout ? 'Time expired' : right ? 'Correct' : 'Incorrect'
      const answer = p.kind === 'stroop' ? inks[input as number]?.[0] ?? String(input) : input
      score(time, right, timeout, timeout ? feedback : answer + ' · ' + feedback)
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
        task: task.text, ink: task.answer, trialStart, answerSeconds: Math.max(0, deadline - now)/1000, correct, incorrect, missed,
        feedback: now - trialStart < 850 ? feedback : '', pressed: task.pressed !== undefined,
        counting: count, topic,
        // Spoken-task pressure, as an examiner would give it, shortly after each prompt.
        hurry: current?.kind === 'subtraction' && now - count.since > 8000 && now - count.since < 11000,
      }
    },
  }
}
