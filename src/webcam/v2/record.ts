import type {Signal} from '../../types/signal'
import type {begin} from '../../lab/run'
import type {RollingResult} from './engine/rolling'
import type {Point,empty} from './engine/secondary'

export type Reading = RollingResult & typeof empty & {
  epoch:number; wave:Point[]; agreement?:number|null
}

export type Observation=Pick<Reading,'time'|'windowStart'|'hr'|'raw'|'sqi'|'reason'|'wave'|'rmssd'|'sdnn'|'rr'|'regularity'|'agreement'> & {beats:{t:number;ms:number}[]}

type Run=ReturnType<typeof begin>
type Column=[string,string,string]

export function v2Recorder(run:Run,models:string[],device:'laptop'|'face'|'fingertip'='laptop'){
  const finger=device==='fingertip'
  const source=finger?'Phone fingertip · contact PPG':device==='face'?'PulseLab V2 · Phone camera':'PulseLab V2 · Fusion'
  const description=finger?'Rear camera with torch · 10 s trailing optical pulse window · unsmoothed phase-contained HR':'18 patches · POS/CHROM/GREEN/LGI/PCA/ICA · end-stamped trailing windows · phase-contained pre-Kalman HR. Neural checks: '+(models.join(', ')||'off')
  run.session.notes=[source,description,'Experimental camera estimates. Pauses excluded.'].filter(Boolean).join(' · ')
  function create(type:Signal['type'],hz:number|null,columns:Column[]):Signal {
    const s:Signal={id:crypto.randomUUID(),sessionId:run.session.id,type,method:finger?'contact-ppg':'webcam-rppg',
      timestampsMs:[],samplingRateHz:hz,isProcessed:true,deviceName:source,processingDescription:description,
      channels:columns.map(([id,name,unit])=>({id,name,unit,values:[],quality:[]}))}
    run.signals.push(s)
    return s
  }
  const columns:Column[]=[
    ['HR','Estimated heart rate','bpm'],['sqi',finger?'Fingertip signal quality':'PulseLab SQI','0–100'],
  ]
  if(!finger)columns.push(['kalman','Tracked rate · diagnostic','bpm'])
  columns.push(['windowMs','Input window','ms'],['delayMs','Processing delay','ms'])
  if(!finger)columns.push(['rmssd','Pulse RMSSD','ms'],['sdnn','Pulse SDNN','ms'],['agreement','Neural agreement','0 or 1'])
  columns.push(['crossPhase','Window spans phases','0 or 1'])
  const hr=create('HR',1,columns)
  const wave=create('BVP',30,[['BVP','Relative pulse','a.u.']])
  const intervals=finger?null:create('IBI',null,[['interval','Pulse interval','ms']])
  const breathing=finger?null:create('RESP',1,[['rr','Respiratory estimate','breaths/min'],['regularity','Respiratory regularity','0–100']])
  function add(s:Signal,t:number,...values:(number|null)[]){
    if(t<0||!Number.isFinite(t)||t<=(s.timestampsMs.at(-1)??-1))return
    s.timestampsMs.push(t)
    s.channels.forEach((c,i)=>{
      const v=Number.isFinite(values[i])?values[i]:null
      c.values.push(v)
      c.quality!.push(v===null?'missing':'good')
    })
  }
  let next=1000,cut=0
  function missing(t:number){
    add(hr,t,null)
    if(breathing)add(breathing,t,null)
    if(wave.channels[0].values.at(-1)!=null)add(wave,t,null)
    cut=t
  }
  function tick(t:number){
    // Leave one worker deadline for an in-flight observation.
    while(next+1400<t){missing(next);next+=1000}
  }
  function write(r:Observation,now:number){
    const t=r.time*1000
    if(t<next-0.001 || t>now+1)return
    while(next+1000<=t+0.001){missing(next);next+=1000}
    next+=1000
    const phase=run.session.phases.findLast(p=>p.startTimeMs<=t)
    const mixed=!phase || r.windowStart*1000<phase.startTimeMs
    if(now-t>1400){missing(t);return}
    // The engine decides acceptance. Windows that began in the previous phase
    // (or in calibration) are kept and flagged in the crossPhase column.
    const valid=r.hr!==null && r.raw!==null && !r.reason
    if(finger)add(hr,t,valid?r.raw:null,r.sqi,t-r.windowStart*1000,Math.max(0,now-t),Number(mixed))
    else add(hr,t,valid?r.raw:null,r.sqi,valid?r.hr:null,t-r.windowStart*1000,
      Math.max(0,now-t),valid?r.rmssd:null,valid?r.sdnn:null,valid?r.agreement??null:null,Number(mixed))
    if(breathing)add(breathing,t,valid?r.rr:null,valid?r.regularity:null)
    if(!valid){
      if(!r.reason.startsWith('Collecting'))cut=t
      if(wave.channels[0].values.at(-1)!=null)add(wave,t,null)
      return
    }
    for(const p of r.wave){
      const ms=p.t*1000
      const last=wave.timestampsMs.at(-1)
      if(ms<=cut || ms>t || (last!=null && ms<=last+16))continue
      if(last!=null && ms-last>100 && wave.channels[0].values.at(-1)!=null)add(wave,last+1,null)
      add(wave,ms,p.v)
    }
    for(const b of r.beats){
      const ms=b.t*1000
      if(intervals && ms-b.ms>=cut && ms<=t && ms>(intervals.timestampsMs.at(-1)??-500)+250)add(intervals,ms,b.ms)
    }
  }
  function finish(t:number){
    while(next<=t){missing(next);next+=1000}
  }
  return {tick,write,finish,gap:(t:number)=>{cut=t;if(wave.channels[0].values.at(-1)!=null)add(wave,t,null)}}
}
