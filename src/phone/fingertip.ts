import {defaults, estimatePulse, interpolate, mean, rate} from '../webcam/v2/engine/signal.ts'
import type {Observation} from '../webcam/v2/record'

export type Color = [number, number, number]
type Frame = {t:number; rgb:Color}
// Search beyond the reporting band so a peak just outside it is rejected.
const search = {...defaults,low:30,high:210}
const windowSeconds = 10
const collect = 'Collecting a steady fingertip pulse'
const cover = 'Gently cover the rear lens and flashlight with your fingertip'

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

  read(t:number, rgb:Color):Observation | undefined {
    if (!Number.isFinite(t) || t < 0) return
    const previous = this.frames.at(-1)
    if (previous && t <= previous.t) return
    const [red, green, blue] = rgb
    // A torch-lit covered lens is predominantly red. Green often retains
    // modulation even when the red channel clips.
    if (red < 45 || red < green * 1.12 || red < blue * 1.25) {
      this.clear()
      this.message = cover
      return
    }
    if (previous && (t - previous.t > 0.20 || rgb.some((v,i)=>Math.abs(v-previous.rgb[i]) > 14))) {
      this.clear()
    }
    this.frames.push({t, rgb})
    while (this.frames.length > 1 && this.frames[1].t <= t-windowSeconds) this.frames.shift()
    if (t < this.next) return
    this.next = Math.floor(t)+1
    const first = this.frames[0].t
    if (t-first < windowSeconds) {
      this.message = collect+' · '+Math.floor(t-first)+' of '+windowSeconds+' s'
      return
    }
    const grid = Array.from({length:windowSeconds*rate+1}, (_,i)=>t-windowSeconds+i/rate)
    const times = this.frames.map(f=>f.t)
    const candidates = [1,0].flatMap(channel=>{
      const values = this.frames.map(f=>f.rgb[channel])
      if (values.some(v=>v<8 || v>248)) return []
      const average = mean(values)
      const normalized = interpolate(times, values.map(v=>(average-v)/average), grid)
      const result = estimatePulse(normalized,search)
      if (result.reason || result.score < 0.55 || result.bpm < defaults.low || result.bpm > defaults.high) return []
      return [result]
    }).sort((a,b)=>b.score-a.score)
    const best = candidates[0]
    const accepted = best && this.frames.length/(t-first)>=15 &&
      candidates.every(other=>Math.abs(other.bpm-best.bpm)<=6)
    this.ready = !!accepted
    this.message = accepted ? 'Signal detected · keep gentle, steady contact' :
      'Weak fingertip pulse · rest your hand and adjust finger pressure'
    return {time:t,windowStart:t-windowSeconds,hr:accepted?best.bpm:null,raw:accepted?best.bpm:null,
      reason:accepted?'':this.message,sqi:accepted?Math.round(best.score*100):null,
      // The shared bandpass estimator trims 15 edge samples on each side.
      wave:accepted?best.filtered.map((v,i)=>({t:grid[i+15],v})):[],
      beats:[],rmssd:null,sdnn:null,rr:null,regularity:null}
  }
}
