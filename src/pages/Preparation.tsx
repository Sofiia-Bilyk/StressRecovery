import {useState} from 'react'
import {problem} from '../lab/run'
import {activities, isStress, respondedKinds, type Experiment} from '../lab/protocol'
import {nback} from '../lab/run'

export default function Preparation({study,start}: {study: Experiment, start: () => void}) {
  const {protocol: p} = study
  const [stage, setStage] = useState(0)
  const [trial, setTrial] = useState(0)
  const [tasks] = useState(() => [0,1].map(i => problem(p.difficulty,i)))
  const [message, setMessage] = useState('')
  const timed = activities(p)
  const arithmetic = timed.some(item=>item.kind==='arithmetic')
  const has = (kind: string) => timed.some(item=>item.kind===kind)
  const responded = timed.some(item=>respondedKinds.includes(item.kind))
  const stressed = timed.some(isStress)
  const camera = p.measurements.includes('Estimated heart rate')
  const seconds = timed.reduce((sum,item) => sum + item.seconds,0)
  const collected = p.measurements.filter(m => m==='Subjective stress'
    ? timed.some(item=>item.kind==='rating') : responded && ['Accuracy','Reaction time'].includes(m))
  if (stage === 0) return <form className="space-y-5 text-left" onSubmit={e => {e.preventDefault(); setStage(1)}}>
    <h1 className="text-3xl font-semibold">{p.phases[0].name}</h1>
    <p className="whitespace-pre-wrap">{p.phases[0].instructions}</p>
    <p>{study.description || timed.map(item=>item.name).join(' → ')}</p>
    <p>Allow up to {Math.floor(seconds/60)}m {seconds%60}s after setup. {stressed && 'Tasks are designed to be demanding and may feel frustrating.'}
      Breathe comfortably and stop if you feel uncomfortable. Participation is voluntary.</p>
    <p>We record phase times, interruptions, task prompts, questionnaire submissions and selected measures
      ({collected.join(', ') || 'none'}). No microphone.</p>
    {camera && <p>During setup, you may choose webcam processing. We analyze face color locally to estimate heart rate and relative pulse.{p.webcamEngine!=='legacy' && ' We also assess signal quality and estimate pulse intervals, variability and breathing when supported.'} No video is saved. You can decline without leaving the study.</p>}
    <p>{p.demo ? 'Your demo stays in memory. Leaving results discards it.' :
      'You decide at the end whether to save under a participant code. Saved data stays in this browser, including after a reload, until it is deleted from the Study Library. Others with access to this browser may see it.'}
      {' '}Stop at any time to discard unsaved responses.</p>
    {p.measurements.includes('EDA') && <p>You may also choose to record skin conductance estimates and raw sensor readings from a USB Pico GSR. You can skip the sensor and still participate.</p>}
    {p.measurements.includes('EMG') && <p>Optional Neural Band EMG measures forearm muscle activity. You can skip it. BaseLine records muscle activity summaries. Raw samples stay in memory. Connecting temporarily disconnects Bluetooth accessories.</p>}
    <label><input type="checkbox" required/> I understand and voluntarily agree to participate.</label>
    <button className="primary">Continue to setup</button>
  </form>

  if (stage === 1) return <form className="space-y-5 text-left" onSubmit={e => {e.preventDefault(); if(arithmetic)setStage(2); else start()}}>
    <h1 className="text-3xl font-semibold">Get ready</h1>
    <p>Choose a quiet place, silence notifications and keep this tab visible.
      You can use a keyboard or touch screen. Try full screen for fewer distractions.</p>
    {has('stroop')&&<p>Color-word task: select the ink color of each word, not the word itself, or press 1–4.</p>}
    {has('nback')&&<p>Working memory: press Match or the space bar when a letter is the same as the one {nback[p.difficulty].n===1?'just before it':nback[p.difficulty].n+' letters before it'}.</p>}
    {has('subtraction')&&<p>Serial subtraction: keep your hands still and count backwards aloud. Nothing is recorded from the microphone.</p>}
    {has('speech')&&<p>Speech preparation: keep your hands still and plan a short talk silently in your head.</p>}
    {arithmetic&&<label>Check your input by entering 42<input required pattern="42" inputMode="numeric" autoComplete="off"/></label>}
    <label><input required type="checkbox"/> I can read the screen and use the controls.</label>
    <label><input required type="checkbox"/> I am comfortable and ready to begin.</label>
    <button className="primary">{arithmetic?'Practice arithmetic':camera?'Continue to camera setup':'Start experiment'}</button>
  </form>

  return <div className="space-y-5">
    <h1 className="text-3xl font-semibold">Practice · {trial} of 2 complete</h1>
    <p>Practice answers are discarded. During the task you have up to {p.deadline ?? 6} seconds per answer.
      Press Enter or select Submit. Each phase advances automatically.</p>
    <p role="status">{message}</p>
    {trial < 2 ? <form key={trial} className="space-y-4" onSubmit={e => {
      e.preventDefault()
      const answer = Number(new FormData(e.currentTarget).get('practice'))
      setMessage(answer === tasks[trial].answer ? 'Correct' : 'The answer was ' + tasks[trial].answer)
      setTrial(trial+1)
    }}>
      <p className="text-3xl">{tasks[trial].text}</p>
      <input autoFocus name="practice" required pattern="[0-9]+" inputMode="numeric" aria-label="Practice answer"/>
      <button className="primary ml-2">Check answer</button>
    </form> : <p>When you start, follow the instructions on each screen. Select a stress score to continue immediately.</p>}
    <button className="primary" onClick={start}>{trial < 2 ? 'Skip practice and start' : 'Start experiment'}</button>
  </div>
}
