import type {Signal} from '../types/signal'

export function compareReference(hr: Signal, csv: string) {
  const [header,...lines]=csv.trim().split(/\r?\n/)
  if (header.trim()!=='timestampMs,bpm') throw Error('Expected timestampMs,bpm as the first line.')
  const errors:number[]=[]
  let previous=-1, index=0
  for (const line of lines) {
    const fields=line.split(',')
    const [t,bpm]=fields.map(Number)
    if (fields.length!==2 || fields.some(f=>!f.trim()) || !Number.isFinite(t) || t<0 ||
        t<=previous || !Number.isFinite(bpm) || bpm<=0) throw Error('Use increasing elapsed milliseconds and positive reference BPM.')
    previous=t
    while (index<hr.timestampsMs.length && hr.timestampsMs[index]<t-499) index++
    if (index===hr.timestampsMs.length || Math.abs(hr.timestampsMs[index]-t)>499) continue
    const channel=hr.channels[0]
    const estimate=channel.values[index]
    if (estimate!=null && channel.quality?.[index]==='good') errors.push(estimate-bpm)
    index++
  }
  const count=errors.length
  if (count<2) throw Error('Need at least two matching usable windows. Check clock alignment and signal quality.')
  const avg=(x:number[])=>x.reduce((a,b)=>a+b,0)/count
  const bias=avg(errors)
  const sd=Math.sqrt(errors.reduce((s,d)=>s+(d-bias)**2,0)/(count-1))
  return {count,total:lines.length,mae:avg(errors.map(Math.abs)),rmse:Math.sqrt(avg(errors.map(d=>d*d))),
    bias,lower:bias-1.96*sd,upper:bias+1.96*sd}
}
