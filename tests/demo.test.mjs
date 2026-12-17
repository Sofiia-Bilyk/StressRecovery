import {test} from 'node:test'
import assert from 'node:assert/strict'
import {begin} from '../src/lab/run.ts'
import {demonstration,experiment} from '../src/lab/protocol.ts'

test('Timed demo preserves real timestamps, skips no ratings, and isolates the research protocol', () => {
  const demo = demonstration()
  const run = begin(demo)
  assert.equal(run.session.isDemo,true)
  assert.equal(begin(experiment()).session.isDemo,false)
  let now = 0
  run.interruption(0,3000,'Lost focus')
  for (let i=0;i<12;i++) {
    const phase = run.view(now).current
    if (phase.kind === 'rating') run.update(now += 2000, i%10)
    else {
      const end = now + phase.seconds*1000
      if (phase.kind === 'arithmetic') {
        run.update(now+513,10)
        for (let t=now+5513;t<end;t+=5000) run.update(t)
      }
      run.update(end)
      now=end
    }
  }
  assert.equal(run.session.durationMs,132000)
  assert.equal(Date.parse(run.session.endedAt)-Date.parse(run.session.startedAt),135000)
  assert.deepEqual(run.signals.find(s=>s.type==='reaction-time').channels[0].values,[513,513])
  assert.deepEqual(run.signals.find(s=>s.type==='subjective-stress').timestampsMs,[17000,39000,66000,83000,105000,132000])
  assert.ok(run.session.events.every((e,i,a)=>!i || e.timestampMs >= a[i-1].timestampMs))
  assert.equal(run.session.status,'completed')
})

test('Missing demo ratings finish at 168 seconds and never fabricate responses', () => {
  const run = begin(demonstration())
  for(let now=40;now<=168000;now+=40) run.update(now)
  assert.equal(run.session.durationMs,168000)
  assert.equal(run.session.events.filter(e=>e.type==='missing').length,6)
  assert.equal(run.signals.some(s=>s.type==='subjective-stress'),false)
})

test('Repeated participant uses original counterbalance assignment', () => {
  const study = experiment()
  study.protocol.participantCode='P01'
  const first=begin(study)
  study.participants.push(first.person)
  study.protocol.participantCode='P02'
  const second=begin(study)
  study.participants.push(second.person)
  const again=begin(study)
  assert.equal(again.person.id,second.person.id)
  assert.notEqual(first.person.id,again.person.id)
  for(const run of [first,second,again]){
    run.update(120000)
    run.update(121000,3)
    run.update(211000)
    run.update(212000,6)
  }
  assert.deepEqual([first,second,again].map(r=>r.view(212000).current.kind),['rest','breathing','breathing'])
})
