import {csv as toCsv,download as save} from '../../research/data'
import {grade} from '../../webcam/pulse'
import {useMemo,useState} from 'react'
import {explorePulse} from '../../webcam/explore'
import {compareReference} from '../../webcam/compare'
import type {Signal} from '../../types/signal'

export default function WebcamQuality({hr,wave,signals}: {hr: Signal,wave?:Signal,signals:Signal[]}) {
  const finger=hr.method==='contact-ppg'
  const v2=hr.channels[1]?.id==='sqi'
  const rows=useMemo(()=>wave&&!v2?explorePulse(wave):[],[wave,v2])
  const extra=signals.filter(s=>s.method==='webcam-rppg'&&['IBI','RESP'].includes(s.type))
  const metrics=[...hr.channels.filter(c=>['sqi','rmssd','sdnn','delayMs','windowMs'].includes(c.id)),...extra.flatMap(s=>s.channels)]
  const [report,setReport]=useState('')
  const channel=hr.channels[0]
  const total=hr.timestampsMs.length
  const good=channel.values.filter(n=>n!=null).length
  function download() {
    if(v2)return save(finger?'fingertip-estimates.csv':'pulselab-estimates.csv',toCsv([
      ['timestampMs',...hr.channels.map(c=>c.id),...(finger?[]:['respiratoryRate','regularity'])],
      ...hr.timestampsMs.map((t,i)=>[t,...hr.channels.map(c=>c.values[i]),...extra.filter(s=>s.type==='RESP').flatMap(s=>s.channels.map(c=>c.values[i]))])
    ]))
    const lines=hr.timestampsMs.map((t,i)=>[t,channel.values[i],channel.quality?.[i],hr.channels[1]?.values[i],grade(channel.values[i],hr.channels[1]?.values[i]??null)].join(','))
    const link=document.createElement('a')
    link.download='webcam-estimates.csv'
    link.href=URL.createObjectURL(new Blob([['timestampMs,estimatedBpm,quality,concentration,signalGrade',...lines].join('\n')],{type:'text/csv'}))
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  async function compare(file:File) {
    try {
      const r=compareReference(hr,await file.text())
      setReport([r.count+' of '+r.total+' matched', 'MAE '+r.mae.toFixed(2), 'RMSE '+r.rmse.toFixed(2),
        'Bias '+r.bias.toFixed(2),'Descriptive agreement limits '+r.lower.toFixed(2)+' to '+r.upper.toFixed(2)+' bpm'].join(' · '))
    } catch (error) { setReport(String(error)) }
  }
  return <section className="my-6 space-y-3 rounded-panel border border-border p-5 text-sm">
    <h2 className="font-semibold">{finger?'Fingertip pulse':'Webcam estimates'} · Experimental</h2>
    {v2 ? <>
      <p>{finger?'Phone fingertip':'PulseLab V2'} · {good} of {total} usable HR updates · {hr.channels.find(c=>c.id==='crossPhase')?.values.filter(v=>v===1).length} updates from windows spanning phases, flagged in crossPhase</p>
      {finger?<p>Heart rate uses the preceding 10 seconds of continuous fingertip contact. Weak signals and windows crossing a phase boundary leave gaps.</p>:<p>Analysis uses accepted rates before Kalman smoothing. Times mark the last input frame. Allow at least 10 seconds after a phase change before interpreting HR. Short phases can have no usable HR. The tracked rate and SQI are diagnostics. SQI is a signal score, not a probability of accuracy.</p>}
      <details>
        <summary className="cursor-pointer">{finger?'Timing and signal quality':'Timing, pulse variability and respiratory estimates'}</summary>
        {!finger&&<p>Session averages below include available values only. Pulse intervals are optical. Variability needs 30 s of clean beats and respiration needs 45 s with agreement between interval and amplitude rhythms. These exploratory measures can span phases and are excluded from recovery metrics.</p>}
        {metrics.map(c=>{
          const values=c.values.filter((v):v is number=>v!==null)
          return <p key={c.id}>{c.name} · {values.length?(values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)+' '+c.unit+' ('+values.length+' samples)':'Unavailable'}</p>
        })}
      </details>
    </> : <>
    <p>{good} of {total} usable seconds · {total ? Math.round(100*(total-good)/total) : 100}% missing</p>
    <p>{total?Math.round(100*good/total):0}% usable. CSV grades reflect spectral concentration, not verified accuracy. Good starts at 75%, moderate at 55%. Weak or absent estimates are marked missing.</p>
    <progress className="w-full accent-primary" max={total || 1} value={good}/>
    <p>Each estimate uses the preceding 10 seconds, which can span phase boundaries. Gaps include warm-up, motion and weak signals. Passing these checks does not establish accuracy.</p>
    </>}
    <button className="text-primary underline" onClick={download}>Download estimates and quality CSV</button>
    {!v2 && <details>
      <summary className="cursor-pointer font-medium">Explore pulse variability and respiratory modulation</summary>
      <p>Experimental only. Peak spacing estimates pulse variability, distinct from ECG HRV. Pulse amplitude modulation may reflect breathing, motion or lighting. These unvalidated values are excluded from recovery metrics.</p>
      {!rows.length&&<p>No eligible 60-second segments. Requires uninterrupted usable frames at 25 fps or more and consistent peak spacing.</p>}
      {rows.map(r=><p key={r.start}>{Math.round(r.start/1000)} s · {r.beats} peaks · pulse interval RMSSD {r.rmssd.toFixed(1)} ms · respiratory estimate {r.resp===null?'unavailable':r.resp+' breaths/min'}</p>)}
    </details>}
    <details>
      <summary className="cursor-pointer font-medium">Compare with a synchronized reference</summary>
      <p className="my-3">Use a CSV headed timestampMs,bpm with one reference average per second {v2?'over each exported window ending at timestampMs. Use windowMs to match the input duration.':'over the same trailing 10 seconds.'} Use elapsed session time excluding pauses. Matching tolerance is 499 ms. Overlapping windows are correlated. This local comparison does not validate the method across people.</p>
      <input aria-label="Reference CSV" type="file" accept=".csv" onChange={e=>{
        const file=e.target.files?.[0]
        if (file) void compare(file)
      }}/>
      <p role="status">{report}</p>
    </details>
  </section>
}
