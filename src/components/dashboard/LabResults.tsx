import type {Session} from '../../types/session'
import type {Signal} from '../../types/signal'
import {cyclesFor} from '../../analysis/recoveryProfile'
import {isPico} from '../../lab/pico'
import {csv,download} from '../../research/data'

export default function LabResults({session, signals}: {session: Session, signals: Signal[]}) {
  const {phases, events} = session
  if (!events.some(e => e.type === 'consent')) return null
  function values(type: Signal['type']) {
    return signals.find(s => s.type === type)?.channels[0]?.values.filter((n): n is number => n != null) ?? []
  }
  const pulse=signals.find(s=>s.method==='webcam-rppg'&&s.type==='HR'&&s.channels[1]?.id==='sqi')
  const answers = values('accuracy')
  const eda=signals.find(isPico)
  const usable=eda ? values('EDA') : []
  function exportEda(){
    if(!eda)return
    const baseline=phases.find(p=>p.type.endsWith('baseline') && p.endTimeMs!==null)
    const [signal,raw]=eda.channels
    const rest=signal.values.filter((g,i):g is number=>g!==null && !!baseline &&
      eda.timestampsMs[i]>=baseline.startTimeMs && eda.timestampsMs[i]<baseline.endTimeMs!)
    const mean=rest.length?rest.reduce((a,b)=>a+b,0)/rest.length:null
    const rows=eda.timestampsMs.map((t,i)=>{
      const g=signal.values[i],v=raw.values[i]
      return [t,v,v===null?null:v*3.3/65535,g,g===null?null:1000/g,mean,
        mean===null||g===null?null:g-mean,g===null?'outside_range':'in_range']
    })
    download('skin-conductance.csv',csv([
      ['elapsed_ms','adc_u16_avg','estimated_volts','estimated_uS','estimated_kOhm','first_baseline_uS','delta_uS','estimate_status'],...rows]))
  }
  const times = values('reaction-time')
  const missed = events.filter(e => e.type === 'timeout').length
  const correct = answers.filter(n => n === 100).length
  const interruptions = events.filter(e => e.type === 'interruption')
  const pairs = cyclesFor(phases).pairs
  function rating(index: number) {
    const p = phases[index]
    if (p?.type !== 'questionnaire') return '—'
    return events.find(e => e.type === 'rating' && e.timestampMs > p.startTimeMs &&
      e.timestampMs <= (p.endTimeMs ?? Infinity))?.description ?? '—'
  }
  return <section className="my-6 rounded-panel border border-border p-5 text-left text-sm">
    <h2 className="font-semibold">{session.isDemo ? 'Demo results · Temporary' : 'Session results'}</h2>
    {pulse && <p>PulseLab V2 · {pulse.channels[0].values.filter(v=>v!==null).length} accepted heart rate estimates across {pulse.timestampsMs.length} updates. See the dashboard for timing and quality.</p>}
    {eda ? <p>Skin conductance · {usable.length ? (usable.reduce((a,b)=>a+b,0)/usable.length).toFixed(2)+' µS mean' : 'No calibrated values'} · {usable.length} of {eda.timestampsMs.length} received samples in range. Experimental estimate.</p> :
      events.some(e=>e.type==='eda-consent') && <p>Skin conductance · No samples received during the session.</p>}
    <p className="my-3 text-muted">{Math.round((session.durationMs ?? 0)/1000)} active seconds · {interruptions.length} interruptions</p>
    {eda && <button className="text-primary underline" onClick={exportEda}>Download skin conductance CSV</button>}
    {answers.length > 0 && <p>{Math.round(correct/answers.length*100)}% accuracy · {correct} correct · {answers.length-correct-missed} incorrect · {missed} missed</p>}
    {times.length > 0 && <p>Mean response time · {Math.round(times.reduce((a,b) => a+b,0)/times.length)} ms across {times.length} answers</p>}
    {pairs.length>0 ? <div className="my-4 overflow-x-auto">
      <table className="w-full whitespace-nowrap text-left">
        <caption className="mb-2 text-left font-medium">Reported stress · 0–10</caption>
        <thead><tr>{['Recovery','Before task','After task','After recovery'].map(label =>
          <th key={label} className="p-2 font-medium">{label}</th>)}</tr></thead>
        <tbody>{pairs.map(({cycle,stress,recovery}) =>
          <tr className="border-t border-border" key={cycle}>
            <td className="p-2">{cycle}. {recovery.name}</td>
            <td className="p-2">{rating(phases.indexOf(stress)-1)}</td>
            <td className="p-2">{rating(phases.indexOf(stress)+1)}</td>
            <td className="p-2">{rating(phases.indexOf(recovery)+1)}</td>
          </tr>)}</tbody>
      </table>
    </div> : events.filter(e=>e.type==='rating').map(e=>
      <p key={e.id}>{(e.timestampMs/1000).toFixed(1)} s · Stress rating {e.description}/10</p>)}
    <p className="text-xs text-muted">{pairs.length>0 && 'A dash means no adjacent rating was recorded. '}{session.notes}</p>
    {interruptions.map(e => <p key={e.id}>{Math.round(e.timestampMs/1000)}s · {e.description}</p>)}
    {events.filter(e => ['questionnaire','skipped','missing'].includes(e.type)).map(e =>
      <p key={e.id}>{Math.round(e.timestampMs/1000)}s · {e.type} · {e.description}</p>)}
  </section>
}
