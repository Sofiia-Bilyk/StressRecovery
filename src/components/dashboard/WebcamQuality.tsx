import {useState} from 'react'
import {compareReference} from '../../webcam/compare'
import type {Signal} from '../../types/signal'

export default function WebcamQuality({hr}: {hr: Signal}) {
  const [report,setReport]=useState('')
  const channel=hr.channels[0]
  const total=hr.timestampsMs.length
  const good=channel.values.filter(n=>n!=null).length
  function download() {
    const lines=hr.timestampsMs.map((t,i)=>[t,channel.values[i],channel.quality?.[i],hr.channels[1]?.values[i]].join(','))
    const link=document.createElement('a')
    link.download='webcam-estimates.csv'
    link.href=URL.createObjectURL(new Blob([['timestampMs,estimatedBpm,quality,concentration',...lines].join('\n')],{type:'text/csv'}))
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
    <h2 className="font-semibold">Webcam estimates · Experimental</h2>
    <p>{good} of {total} usable seconds · {total ? Math.round(100*(total-good)/total) : 100}% missing</p>
    <progress className="w-full accent-primary" max={total || 1} value={good}/>
    <p>Each estimate uses the preceding 10 seconds, which can span phase boundaries. Gaps include warm-up, motion and weak signals. Passing these checks does not establish accuracy.</p>
    <button className="text-primary underline" onClick={download}>Download estimates and quality CSV</button>
    <details>
      <summary className="cursor-pointer font-medium">Compare with a synchronized reference</summary>
      <p className="my-3">Use a CSV headed timestampMs,bpm with one reference average per second over the same trailing 10 seconds. Use elapsed session time excluding pauses. Matching tolerance is 499 ms. Overlapping windows are correlated. This local comparison does not validate the method across people.</p>
      <input aria-label="Reference CSV" type="file" accept=".csv" onChange={e=>{
        const file=e.target.files?.[0]
        if (file) void compare(file)
      }}/>
      <p role="status">{report}</p>
    </details>
  </section>
}
