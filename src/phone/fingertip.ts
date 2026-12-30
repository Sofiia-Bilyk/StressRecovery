import {defaults, estimatePulse, interpolate, mean, rate} from '../webcam/v2/engine/signal.ts'
import type {Observation} from '../webcam/v2/record'

export type Color = [number, number, number]
type Frame = {t:number; regions:Color[]}
// Search beyond the reporting band so a peak just outside it is rejected.
const search = {...defaults,low:30,high:210}
const windowSeconds = 10
const collect = 'Collecting a steady fingertip pulse'
const cover = 'Try another lens until the preview fills with red or orange'
const exposed = ([r,g,b]:Color)=>r>=45 && r>=g*1.12 && r>=b*1.25
const inRange = (v:number)=>v>=8 && v<=248

// A nearby LED can saturate just one side of the image. Keep spatial
// averages separate so a usable part of the lens can still contribute.
export function lensRegions(pixels:Uint8ClampedArray,size=16):Color[] {
  const regions:Color[]=[[0,0,0],[0,0,0],[0,0,0],[0,0,0]]
  const half=size/2,count=half*half
  for(let y=0;y<size;y++){
    for(let x=0;x<size;x++){
      const rgb=regions[(y>=half?2:0)+(x>=half?1:0)]
      const index=4*(y*size+x)
      for(let c=0;c<3;c++)rgb[c]+=pixels[index+c]/count
    }
  }
  return regions
}

/** Analyze only continuous contact. Time is in seconds on the active session clock. */
export class FingertipPulse {
  private frames: Frame[] = []
  private next = 0
  message = collect
  ready = false

  clear() {
    this.frames = []
    this.next = 0
    this.ready = false
    this.message = collect
  }

  /** Move buffered frames onto a new clock (calibration to session time). */
  shift(offset:number) {
    if(!Number.isFinite(offset))return this.clear()
    for(const f of this.frames)f.t+=offset
    this.next+=offset
  }

  read(t:number, regions:Color[]):Observation | undefined {
    if (!Number.isFinite(t) || t < 0) return
    const previous = this.frames.at(-1)
    if (previous && t <= previous.t) return
    const covered=regions.filter(exposed)
    if (!covered.length || covered.length<regions.length/2) {
      this.clear()
      this.message = regions.every(([r])=>r<45)?'Too dark · check the flashlight and move your fingertip toward it':cover
      return
    }
    if(!covered.some(([red,green])=>inRange(red)||inRange(green))){
      this.clear()
      this.message='No usable exposure · shift your finger slightly and ease pressure'
      return
    }
    if (previous && t-previous.t>0.20) {
      this.clear()
      this.message='Camera frames interrupted · hold still for a fresh 10 seconds'
    } else if(previous && regions.some((rgb,i)=>rgb.some((v,c)=>Math.abs(v-previous.regions[i][c])>14))){
      this.clear()
      this.message='Contact or lighting changed · rest your hand and keep still'
    }
    this.frames.push({t,regions})
    while (this.frames.length > 1 && this.frames[1].t <= t-windowSeconds) this.frames.shift()
    if (t < this.next) return
    this.next = Math.floor(t)+1
    const first = this.frames[0].t
    if (t-first < windowSeconds) {
      if(t-first>=1)this.message = collect+' · '+Math.floor(t-first)+' of '+windowSeconds+' s'
      return
    }
    const grid = Array.from({length:windowSeconds*rate+1}, (_,i)=>t-windowSeconds+i/rate)
    const times = this.frames.map(f=>f.t)
    const candidates = [1,0].flatMap(channel=>{
      // Use a fixed mask over the full window. Switching regions per frame
      // could manufacture a pulse from changes in image brightness.
      const usable=regions.map((_,i)=>i).filter(i=>this.frames.every(f=>
        exposed(f.regions[i]) && inRange(f.regions[i][channel])))
      if(!usable.length)return []
      const values=this.frames.map(f=>mean(usable.map(i=>f.regions[i][channel])))
      const average = mean(values)
      const normalized = interpolate(times, values.map(v=>(average-v)/average), grid)
      const result = estimatePulse(normalized,search)
      if (result.reason || result.score < 0.55 || result.bpm < defaults.low || result.bpm > defaults.high) return []
      return [result]
    }).sort((a,b)=>b.score-a.score)
    const best = candidates[0]
    const fps=(this.frames.length-1)/(t-first)
    const accepted = best && fps>=15 &&
      candidates.every(other=>Math.abs(other.bpm-best.bpm)<=6)
    this.ready = !!accepted
    this.message = accepted ? 'Signal detected · keep gentle, steady contact' :
      fps<15 ? 'Low frame rate · close other camera apps and keep BaseLine visible' :
      'Weak fingertip pulse · rest your hand and adjust finger pressure'
    return {time:t,windowStart:t-windowSeconds,hr:accepted?best.bpm:null,raw:accepted?best.bpm:null,
      reason:accepted?'':this.message,sqi:accepted?Math.round(best.score*100):null,
      // The shared bandpass estimator trims 15 edge samples on each side.
      wave:accepted?best.filtered.map((v,i)=>({t:grid[i+15],v})):[],
      beats:[],rmssd:null,sdnn:null,rr:null,regularity:null}
  }
}
