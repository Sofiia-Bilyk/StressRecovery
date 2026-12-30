import test from 'node:test'
import assert from 'node:assert/strict'
import {begin, box, breathing, guide, problem} from '../src/lab/run.ts'
import {experiment, phase} from '../src/lab/protocol.ts'

test('Two cycles record baseline, pre/post ratings, washout, ordered recovery and debrief', () => {
  const study = experiment()
  for (const p of study.protocol.phases) p.seconds = 1
  const run = begin(study)
  let now = 0
  for (let i=0; i<13; i++) {
    const p = run.view(now).current
    if (!p) break
    now += p.kind === 'rating' ? 500 : 1000
    run.update(now, p.kind === 'rating' ? 0 : undefined)
  }
  assert.equal(run.session.status,'completed')
  assert.deepEqual(run.session.phases.map(p => p.type), [
    'resting-baseline','questionnaire','stress','questionnaire','recovery','questionnaire',
    'washout','questionnaire','stress','questionnaire','recovery','questionnaire',
  ])
  assert.equal(run.session.phases[0].endTimeMs,1000)
  assert.deepEqual(run.signals.find(s=>s.type==='subjective-stress').channels[0].values,[0,0,0,0,0,0])
  assert.equal(run.view(13000).missed,2)
})

test('Deadlines exclude late answers and reaction time is measured per problem', () => {
  const study = experiment()
  study.protocol.phases = [phase('arithmetic')]
  study.protocol.deadline = 3
  const run = begin(study)
  const [a,b] = run.view(0).task.split(' + ').map(Number)
  run.update(450,a+b)
  run.update(1000,-100)
  run.update(4000,1)
  const view = run.view(4000)
  assert.deepEqual([view.correct,view.incorrect,view.missed],[1,1,1])
  assert.deepEqual(run.signals.find(s=>s.type==='accuracy').channels[0].values,[100,0,0])
  assert.deepEqual(run.signals.find(s=>s.type==='reaction-time').channels[0].values,[450,550])
})

test('Assessment timestamps distinguish missing, maximum, optional answers and skips', () => {
  const study = experiment()
  study.protocol.phases = ['rating','rating','questionnaire','questionnaire'].map(phase)
  const run = begin(study)
  run.update(10,11)
  run.update(15000,9)
  run.update(15500,10)
  run.update(16000,['5',''])
  run.update(16500,[])
  assert.deepEqual(run.signals[0].timestampsMs,[15500])
  assert.deepEqual(run.session.events.filter(e=>e.type!=='phase').map(e=>e.type),
    ['consent','missing','rating','questionnaire','skipped'])
})

test('Breathing uses configured intervals and arithmetic preserves structure by trial', () => {
  assert.equal(breathing(0,3,5).scale,.5)
  assert.equal(breathing(3000,3,5).cue,'Exhale')
  assert.equal(breathing(3000,3,5).scale,1)
  assert.equal(breathing(8000,3,5).cue,'Inhale')
  for (const level of ['Easy','Moderate','Hard']) {
    assert.match(problem(level,0).text,/\+/)
    assert.match(problem(level,1).text,/−/)
  }
})

test('Color-word trials score the ink color by key index and time out at the limit', () => {
  const study = experiment()
  study.protocol.phases = [phase('stroop')]
  study.protocol.deadline = 2
  const run = begin(study)
  const ink = run.view(0).ink
  run.update(300, ink)
  run.update(800, (run.view(800).ink + 1) % 4)
  run.update(3000)
  const view = run.view(3000)
  assert.deepEqual([view.correct, view.incorrect, view.missed], [1, 1, 1])
  assert.deepEqual(run.signals.find(s => s.type === 'reaction-time').channels[0].values, [300, 500])
  assert.match(run.session.events.find(e => e.type === 'problem').description, /^(RED|BLUE|GREEN|YELLOW) in (red|blue|green|yellow)$/)
})

test('N-back scores matches, misses and false alarms once per letter', () => {
  const study = experiment()
  study.protocol.phases = [phase('nback')]
  study.protocol.difficulty = 'Easy'
  const run = begin(study)
  const letters = []
  for (let t = 0; t < 90000; t += 3000) {
    const target = t > 0 && run.view(t).task === letters.at(-1)
    letters.push(run.view(t).task)
    if (target) run.update(t + 400, 1)
    run.update(t + 3000)
  }
  const view = run.view(90000)
  assert.equal(view.correct, 30)
  assert.equal(view.incorrect + view.missed, 0)
  assert.ok(letters.some((l, i) => l === letters[i - 1]))
  assert.equal(run.session.phases[0].type, 'stress')
})

test('Hands-free tasks need no input, record their prompts and pair with any intervention', () => {
  const study = experiment()
  study.protocol.phases = ['subtraction', 'muscle', 'speech', 'nature'].map(phase)
  const run = begin(study)
  for (let t = 40; t <= 480000; t += 40) run.update(t)
  assert.equal(run.session.status, 'completed')
  assert.deepEqual(run.session.phases.map(p => p.type), ['stress', 'recovery', 'stress', 'recovery'])
  assert.deepEqual(run.session.phases.map(p => p.cycle), [1, 1, 2, 2])
  const prompts = run.session.events.filter(e => e.type === 'prompt')
  assert.equal(prompts.length, 5)
  assert.match(prompts[0].description, /^Count down from \d{4} by 13$/)
  assert.match(prompts[1].description, /^Start again from/)
  assert.equal(prompts[1].timestampMs, 20000)
  const cues = run.session.events.filter(e => e.type === 'cue')
  assert.equal(cues.length, 20)
  assert.deepEqual(cues.slice(0, 2).map(e => [e.timestampMs, e.description.split(' · ')[0]]), [[90000, 'Tense'], [95000, 'Release and relax']])
  assert.equal(run.session.events.filter(e => e.type === 'topic').length, 1)
  assert.ok(run.session.events.every((e, i, a) => !i || e.timestampMs >= a[i - 1].timestampMs))
})

test('Box breathing moves round the square with equal counts', () => {
  assert.deepEqual(box(0, 4), {cue: 'Inhale', seconds: 4, x: 0, y: 1})
  assert.deepEqual(box(6000, 4), {cue: 'Hold', seconds: 2, x: .5, y: 0})
  assert.equal(box(9000, 4).cue, 'Exhale')
  assert.equal(box(15000, 4).cue, 'Hold')
  assert.equal(guide('scan', 41000).index, 2)
})
