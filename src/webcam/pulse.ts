export type RGB = [number, number, number]
interface Frame {t: number, rgb: RGB}
interface Point {t: number, value: number}

const mean = (a: number[]) => a.reduce((x,y) => x+y,0)/a.length
const rms = (a: number[]) => Math.sqrt(mean(a.map(x => x*x)))

// Causal POS adaptation. Project normalized color onto two chrominance axes.
function project(frames: Frame[]) {
  const avg = [0,1,2].map(i => mean(frames.map(f => f.rgb[i])))
  if (avg.some(n => n < 5)) return null
  const x: number[] = [], y: number[] = []
  for (const {rgb} of frames) {
    const [r,g,b] = rgb.map((v,i) => v/avg[i])
    x.push(g-b)
    y.push(g+b-2*r)
  }
  const a = rms(x), b = rms(y)
  if (b < 1e-6 || a < 1e-6) return null
  return x.at(-1)! + a/b*y.at(-1)!
}

// Evaluate the spectrum at actual capture times instead of assuming a constant frame rate.
export function spectrum(points: Point[]) {
  const rejected = {bpm:null, concentration:0}
  if (points.length < 100) return rejected
  const start = points[0].t
  const span = points.at(-1)!.t-start
  if (span < 9700) return rejected
  let lost = 0
  for(let i=1;i<points.length;i++){
    const dt=points[i].t-points[i-1].t
    if(dt<=0||dt>450)return rejected
    if(dt>120)lost+=dt
  }
  if(lost>span*.1)return rejected
  const offset = mean(points.map(p => p.value))
  // Suppress isolated extreme values in the spectrum only. Preserve the recorded trace.
  const centered = points.map(p=>p.value-offset)
  const median = centered.map(Math.abs).sort((a,b)=>a-b)[Math.floor(points.length/2)]
  const bound = 6*median
  const data = points.map((p,i) => {
    const lo=Math.max(0,i-2),hi=Math.min(points.length,i+3)
    const local=mean(centered.slice(lo,hi))
    const value=Math.abs(centered[i])>bound?local:centered[i]
    return {t:(p.t-start)/1000,value:value*Math.sin(Math.PI*(p.t-start)/span)**2}
  })
  const amplitude = rms(data.map(p => p.value))
  if (!Number.isFinite(amplitude) || amplitude < .00008 || amplitude > .04) return rejected
  const power: number[] = []
  for (let rate=30;rate<=210;rate++) {
    let s=0,c=0
    for (const p of data) {
      const angle = 2*Math.PI*rate*p.t/60
      s += p.value*Math.sin(angle)
      c += p.value*Math.cos(angle)
    }
    power.push(s*s+c*c)
  }
  const peak = power.indexOf(Math.max(...power))
  const mass = (a: number[]) => a.reduce((n,v)=>n+v,0)
  const concentration = mass(power.slice(Math.max(0,peak-8),peak+9))/mass(power)
  const rate = peak+30
  return {bpm: rate>=42 && rate<=180 && concentration>=.55 ? rate : null, concentration}
}

export class Pulse {
  frames: Frame[] = []
  points: Point[] = []
  last = -Infinity
  check = -Infinity
  bpm: number | null = null
  concentration = 0
  message = 'Collecting steady frames'
  progress = 0
  interrupt(t:number,message:string) {
    this.bpm=null
    this.concentration=0
    this.check=-Infinity
    this.message=message
    if(t-this.last>450)this.reset(message)
  }
  reset(message: string) {
    this.frames = []
    this.points = []
    this.bpm = null
    this.concentration = 0
    this.check = -Infinity
    this.message = message
    this.progress=0
  }
  push(t: number, rgb: RGB) {
    if (t <= this.last) return null
    if (t-this.last > 450) this.reset('Collecting steady frames')
    this.last = t
    const previous = this.frames.at(-1)
    if (previous && rgb.some((v,i)=>Math.abs(v-previous.rgb[i]) > 12))
      this.reset('Keep lighting steady')
    this.frames.push({t,rgb})
    while (this.frames[0].t < t-1600) this.frames.shift()
    this.progress=Math.min(1,(t-(this.points[0]?.t??this.frames[0].t)+(this.points.length?1450:0))/11250)
    if (t-this.frames[0].t < 1420 || this.frames.length < 15) {
      if(this.points.length)this.interrupt(t,'Keep the camera steady')
      return null
    }
    const value = project(this.frames)
    if (value === null || !Number.isFinite(value) || Math.abs(value)>.1) {
      this.reset('Insufficient color signal')
      return null
    }
    this.points.push({t,value})
    while (this.points[0].t < t-10000) this.points.shift()
    if (t-this.points[0].t < 9700) {
      this.bpm=null
      this.message = 'Hold still · ' + Math.ceil((10000-t+this.points[0].t)/1000) + 's remaining'
    } else if (t-this.check >= 950) {
      this.check = t
      const result = spectrum(this.points)
      this.bpm = result.bpm
      this.concentration = result.concentration
      this.message = this.bpm === null ? 'Weak signal · Face a steady light and relax your jaw' : 'Signal check passed'
    }
    return value
  }
}

export type Regions = {zones:(RGB|null)[]}
export function grade(bpm:number|null, concentration:number|null) {
  if (bpm==null) return concentration ? 'Weak' : 'No signal'
  return (concentration??0)>=.75 ? 'Good' : 'Moderate'
}

// Keep separate histories so glare or motion on one cheek cannot reset the others.
export class RegionalPulse {
  tracks=[new Pulse(),new Pulse(),new Pulse()]
  selected=this.tracks[0]
  get tracking(){return this.tracks.some(p=>p.frames.length)}
  reset(reason:string){for(const p of this.tracks)p.reset(reason)}
  interrupt(t:number,reason:string){for(const p of this.tracks)p.interrupt(t,reason)}
  push(t:number,sample:RGB|Regions){
    const zones='zones' in sample ? sample.zones : [sample]
    const values=this.tracks.map((p,i)=>{
      const rgb=zones[i]
      if(rgb)return p.push(t,rgb)
      p.interrupt(t,'Adjust lighting')
      return null
    })
    const previous=this.selected
    const ranked=this.tracks.filter((_,i)=>zones[i]).sort((a,b)=>
      Number(b.bpm!==null)-Number(a.bpm!==null)||b.concentration-a.concentration||b.progress-a.progress)
    const best=ranked[0]
    if(best && (previous.bpm===null || best.concentration>previous.concentration+.08))
      this.selected=best
    // Break the waveform at changes of source.
    return previous===this.selected ? values[this.tracks.indexOf(previous)] : null
  }
}
