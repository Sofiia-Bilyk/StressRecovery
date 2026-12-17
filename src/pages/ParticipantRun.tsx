import {useEffect, useRef, useState} from 'react'
import {begin, breathing} from '../lab/run'
import type {Experiment} from '../lab/protocol'
import {saveRun} from '../storage/saveRun'

interface Props {
  study: Experiment
  close: () => void
  saved: (study: Experiment) => void
}

export default function ParticipantRun({study, close, saved}: Props) {
  const {protocol} = study
  const run = useRef<ReturnType<typeof begin> | null>(null)
  const origin = useRef(0)
  const [view, setView] = useState<ReturnType<ReturnType<typeof begin>['view']>>()
  const [status, setStatus] = useState('ready')
  const [paused, setPaused] = useState(false)
  const pauseTime = useRef(0)

  function start() {
    run.current = begin(study)
    origin.current = performance.now()
    setView(run.current.view(0))
    setStatus('running')
  }
  function tick(input?: number | string[]) {
    const active = run.current
    if (!active || pauseTime.current) return
    const now = performance.now() - origin.current
    active.update(now, input)
    setView(active.view(now))
    if (active.session.status === 'completed') setStatus('finished')
  }
  useEffect(() => {
    if (status !== 'running') return
    const interval = window.setInterval(() => tick(), 40)
    function visibility() {
      if (!document.hidden || pauseTime.current) return
      pauseTime.current = performance.now()
      setPaused(true)
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [status])

  function resume() {
    const delay = performance.now() - pauseTime.current
    run.current?.session.events.push({
      id: crypto.randomUUID(), type:'interruption', timestampMs: pauseTime.current - origin.current,
      description: 'Paused for ' + Math.round(delay) + ' ms while away',
    })
    origin.current += delay
    pauseTime.current = 0
    setPaused(false)
  }
  async function persist() {
    if (!run.current || status === 'saving') return
    setStatus('saving')
    try {
      const result = await saveRun(study, run.current)
      saved(result)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }
  const p = view?.current
  const pace = breathing(view?.elapsed ?? 0, protocol.inhale ?? 4, protocol.exhale ?? 6)
  const attempted = view ? view.correct + view.incorrect + view.missed : 0

  return <div className="lab fixed inset-0 z-[100] overflow-auto bg-white p-5 text-center">
    <div className="mx-auto max-w-3xl">
      <header className="sticky top-0 flex items-center justify-between gap-3 bg-white py-3">
        <span className="text-muted">BaseLine · {study.name}</span>
        {status !== 'saving' && <button onClick={close}>
          {status === 'ready' || status === 'saved' ? 'Exit' : 'Stop and discard'}
        </button>}
      </header>
      {status === 'ready' ? <div className="mt-16 space-y-6">
        <h1 className="text-3xl font-semibold">{protocol.phases[0].name}</h1>
        <p className="whitespace-pre-wrap">{protocol.phases[0].instructions}</p>
        <p>You will rest, solve timed arithmetic problems and try recovery activities.
          Each answer has up to {protocol.deadline ?? 6} seconds. Press Enter to submit.</p>
        <p>Phase times, optional questionnaire responses and selected measurements
          ({protocol.measurements.filter(m => ['Accuracy','Reaction time','Subjective stress'].includes(m)).join(', ') || 'none'})
          are saved locally only when you choose to save at the end.
          No camera or physiological recording. Stop at any time to discard this session.</p>
        <button className="primary" onClick={start}>I agree and want to begin</button>
      </div> : paused ? <button onClick={resume}>Resume session</button> : p && view ?
        <div key={p.id} className="mt-8 space-y-6">
          <progress className="w-full accent-primary" max={view.count} value={view.position+1}/>
          <div className="measurement text-muted">Phase {view.position+1} of {view.count} · {view.remaining}s remaining</div>
          <h1 className="text-3xl font-semibold">{p.name}</h1>
          {p.kind !== 'questionnaire' && <p className="whitespace-pre-wrap text-lg">{p.instructions}</p>}
          {p.kind === 'arithmetic' && <form key={view.trialStart} className="space-y-4" onSubmit={e => {
            e.preventDefault()
            const value = String(new FormData(e.currentTarget).get('answer')).trim()
            if (/^\d+$/.test(value)) tick(Number(value))
          }}>
            <p className="measurement text-5xl font-medium">{view.task}</p>
            <p className="measurement">Answer within {view.answerSeconds.toFixed(1)}s</p>
            <input autoFocus required name="answer" inputMode="numeric" autoComplete="off" pattern="[0-9]+" aria-label="Answer"/>
            <button className="primary ml-2">Submit</button>
            <p role="status">{view.feedback}</p>
          </form>}
          {p.kind === 'breathing' && <div className="relative mx-auto grid size-60 place-items-center">
            <div className="absolute inset-0 rounded-full border border-teal-300 bg-teal-50 motion-reduce:!transform-none"
              style={{transform:'scale(' + pace.scale + ')'}}/>
            <span className="relative text-xl font-medium text-primary">{pace.cue} · {pace.seconds}s</span>
          </div>}
          {p.kind === 'rating' && <>
            <div className="flex flex-wrap justify-center gap-2">
              {Array.from({length:11},(_,i) => <button key={i} onClick={() => tick(i)}>{i}</button>)}
            </div>
            <p>0 = no stress · 10 = extreme stress</p>
          </>}
          {p.kind === 'questionnaire' && <form className="space-y-4 text-left" onSubmit={e => {
            e.preventDefault()
            tick(new FormData(e.currentTarget).getAll('response').map(String))
          }}>
            <p>Optional · 0 = not at all · 10 = extremely</p>
            {p.instructions.split('\n').filter(q => q.trim()).map((q,i) =>
              <label key={i}>{q}<select name="response" defaultValue="">
                <option value="">Unanswered</option>
                {Array.from({length:11},(_,j) => <option key={j}>{j}</option>)}
              </select></label>)}
            <button className="primary">Submit</button>
            <button className="ml-2" type="button" onClick={() => tick([])}>Skip</button>
          </form>}
        </div> : view && <div className="mt-16 space-y-5">
          <h1 className="text-3xl font-semibold">{protocol.phases.at(-1)?.name}</h1>
          <p className="whitespace-pre-wrap">{protocol.phases.at(-1)?.instructions}</p>
          {protocol.measurements.includes('Accuracy') && attempted > 0 &&
            <p>{view.correct} correct · {view.incorrect} incorrect · {view.missed} missed · {Math.round(view.correct/attempted*100)}% accuracy</p>}
          {status === 'error' && <p role="alert">Unable to save. Check browser storage and whether the study changed in another tab.</p>}
          {status === 'saved' ? <button className="primary" onClick={close}>Saved · Return to lab</button> :
            <button className="primary" disabled={status === 'saving'} onClick={persist}>Save session on this device</button>}
        </div>}
    </div>
  </div>
}
