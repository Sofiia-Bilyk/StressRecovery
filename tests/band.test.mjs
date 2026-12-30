import test from 'node:test'
import assert from 'node:assert/strict'
import {bandClock,bandSignal,appendBand} from '../src/lab/band.ts'

const window1={id:1,start:970,end:1095,channels:[1,2,3,4,5,6,7,8]}
const data={stream:'A',demo:false,now:1100,windows:[window1]}

test('Reader clock alignment, duplicate polls, stale data and stream changes',()=>{
  const sync=bandClock()
  assert.deepEqual(sync(data,200,210),[{...window1,start:75,end:200}])
  assert.deepEqual(sync(data,210,222),[])
  assert.deepEqual(bandClock()({...data,now:3000},100,101),[])
  assert.throws(()=>sync({...data,stream:'B'},211,215))
  assert.throws(()=>sync({...data,windows:[{...window1,channels:[1]}]},211,215))
})

test('Band windows respect phase boundaries, missing channels, pauses and duplicates',()=>{
  const signal=bandSignal('test')
  const phases=[{startTimeMs:0,endTimeMs:1000},{startTimeMs:1000,endTimeMs:null}]
  const add=(w,f=t=>t)=>appendBand(signal,phases,w,f)
  assert.equal(add(window1),false)
  const w={...window1,start:1001,end:1125}
  assert.equal(add(w,()=>null),false)
  assert.equal(add(w,t=>t<1020?null:t),false)
  assert.ok(add(w))
  assert.equal(add(w),false)
  assert.ok(add({...w,start:1126,end:1250,channels:[null,...w.channels.slice(1)]}))
  assert.deepEqual(signal.channels[0].values,[4.5,null])
  assert.deepEqual(signal.channels[8].values,[8,8])
})
