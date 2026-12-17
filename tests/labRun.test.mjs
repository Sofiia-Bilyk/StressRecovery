import test from 'node:test'
import assert from 'node:assert/strict'
import {begin, breathing, problem} from '../src/lab/run.ts'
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
