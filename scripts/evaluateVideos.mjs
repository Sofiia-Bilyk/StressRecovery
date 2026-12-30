// Replay dumped video frames (scripts/dumpVideoFrames.mjs) through the V2
// engine exactly as the worker runs it: once per second over a 30 s buffer.
// Prints per-second readings and coverage of the recording duration.
// Usage: node scripts/evaluateVideos.mjs <dump folder> [reference.json]
// A reference file maps video name to {bpm} or {times: [...], bpm: [...]}.
import {readdir, readFile} from 'node:fs/promises'
import {join, basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {rolling, RateTracker} from '../src/webcam/v2/engine/rolling.ts'
import {defaults} from '../src/webcam/v2/engine/signal.ts'

export function replay(frames, options = {...defaults, correction: true}) {
  const tracker = new RateTracker(), buffer = [], rows = []
  let next = 1
  for (const f of frames) {
    buffer.push(f)
    while (f.t - buffer[0].t > 30) buffer.shift()
    if (f.t >= next) {
      next = Math.floor(f.t) + 1
      const r = rolling(buffer, options, tracker)
      rows.push({t: f.t, hr: r.raw, sqi: r.sqi, reason: r.reason})
    }
  }
  return rows
}

// A reference maps a video name to {bpm} or {times, bpm}, optionally with
// uncertain: true or uncertainAfter: seconds. Uncertain seconds count toward
// coverage but not accuracy.
function referenceAt(ref, t) {
  if (!ref || ref.uncertain || (ref.uncertainAfter != null && t > ref.uncertainAfter)) return null
  if (ref.times) {
    let k = 0
    while (k < ref.times.length - 1 && ref.times[k + 1] <= t) k++
    return ref.bpm[k]
  }
  return ref.bpm ?? null
}

export async function evaluate(folder, references = {}, options, quiet = false, engine = replay) {
  const files = (await readdir(folder)).filter(f => f.endsWith('.json')).sort()
  const summary = []
  for (const file of files) {
    const name = basename(file, '.json')
    const {frames} = JSON.parse(await readFile(join(folder, file), 'utf8'))
    const rows = engine(frames, options)
    const seconds = Math.floor(frames.at(-1).t - frames[0].t)
    const ref = references[name]
    const readings = rows.filter(r => r.hr != null)
    const scored = readings.map(r => ({r, ref: referenceAt(ref, r.t)})).filter(x => x.ref != null)
    const errors = scored.map(x => Math.abs(x.r.hr - x.ref))
    const s = {name, seconds, readings: readings.length, coverage: readings.length / seconds,
      first: readings[0]?.t ?? null, scored: scored.length,
      accurate: errors.filter(e => e <= 5).length, mae: errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null, rows}
    summary.push(s)
    if (!quiet) {
      console.log(`${name}  coverage ${(100 * s.coverage).toFixed(0)}% (${s.readings}/${seconds})  first ${s.first?.toFixed(1) ?? '-'} s` +
        (s.scored ? `  within 5 bpm ${s.accurate}/${s.scored}  MAE ${s.mae.toFixed(1)}` : '  (no confident reference)'))
      console.log('  ' + rows.map(r => r.hr == null ? '·' : Math.round(r.hr)).join(' '))
    }
  }
  const total = summary.reduce((a, s) => a + s.seconds, 0)
  const result = {
    coverage: summary.reduce((a, s) => a + s.readings, 0) / total,
    accuracy: summary.reduce((a, s) => a + s.accurate, 0) / Math.max(1, summary.reduce((a, s) => a + s.scored, 0)),
    mae: summary.filter(s => s.mae != null).reduce((a, s) => a + s.mae * s.scored, 0) / Math.max(1, summary.reduce((a, s) => a + s.scored, 0)),
    summary,
  }
  if (!quiet) console.log(`overall coverage ${(100 * result.coverage).toFixed(1)}%  accuracy ${(100 * result.accuracy).toFixed(1)}% within 5 bpm  MAE ${result.mae.toFixed(1)}`)
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [folder, refFile] = process.argv.slice(2)
  const refs = refFile ? JSON.parse(await readFile(refFile, 'utf8')) : {}
  await evaluate(folder, refs)
}
