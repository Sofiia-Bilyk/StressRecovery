import { useEffect, useImperativeHandle, useState, type Ref } from 'react'
import { ArrowDown, ArrowUp, Copy, Eye, Plus, Save, Trash2 } from 'lucide-react'
import { createStudy, getAllStudies, saveStudy } from '../storage/studyRepository'
import type { Study } from '../types/study'
import {
  demonstration, duplicate, duration, experiment, isRecovery, orderedPhases, phase,
  prepareStudy, sources, templates, validate,
  type Experiment, type Kind, type Phase, type Protocol,
} from '../lab/protocol'
import './VirtualLab.css'
import ParticipantRun from './ParticipantRun'
import {draftFor} from '../research/preferences'
import {online} from '../storage/temporary'

const kinds = Object.keys(templates) as Kind[]
function time(seconds: number) {
  return Math.floor(seconds / 60) + 'm ' + seconds % 60 + 's'
}
function tone(p: Phase) {
  if (isRecovery(p)) return 'bg-phase-recovery'
  if (p.kind === 'arithmetic') return 'bg-phase-stress'
  if (p.kind === 'baseline') return 'bg-phase-baseline'
  return 'bg-surface'
}

interface Props {
  ref: Ref<{ canLeave: () => boolean }>
  active?: Study
  onSaved: (s: Study) => void
  onResults: (s: Study) => void
}

export default function VirtualLab({active, onSaved, onResults, ref}: Props) {
  const [studies, setStudies] = useState<Study[]>([])
  const [draft, setDraft] = useState(() => draftFor(active?.source === 'virtual-lab' && active.status === 'draft' ? active : undefined))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState<Experiment>()
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState(0)
  const [adding, setAdding] = useState<Kind>('rating')
  const [preview, setPreview] = useState<Phase[]>()
  const [step, setStep] = useState(0)
  const [tab, setTab] = useState('Researcher setup')
  const protocol = draft.protocol
  const { phases, measurements } = protocol
  const current = phases[selected]
  const errors = validate(draft)
  const saved = studies.some(s => s.id === draft.id)

  useImperativeHandle(ref, () => ({
    canLeave: () => !running && !saving && (!dirty || window.confirm('Discard unsaved Virtual Lab edits?')),
  }), [dirty, saving, running])

  useEffect(() => {
    let mounted = true
    getAllStudies().then(all => {
      if (mounted) setStudies(all.filter(s => s.source === 'virtual-lab' && s.status === 'draft'))
    }).catch(() => setMessage('Could not read local studies. Reload to try again.'))
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (online || (!dirty && !running)) return
    function warn(event: BeforeUnloadEvent) { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, running])

  function edit(change: Partial<Experiment>) {
    setDraft({...draft, ...change})
    setDirty(true)
    setMessage('')
  }
  function configure(change: Partial<Protocol>) {
    edit({protocol: {...protocol, ...change}})
  }
  function replace(change: Partial<Phase>) {
    configure({phases: phases.with(selected, {...current, ...change})})
  }
  function move(to: number) {
    const next = phases.toSpliced(selected, 1)
    next.splice(to, 0, current)
    configure({phases: next})
    setSelected(to)
  }
  function open(next: Experiment, copy = false) {
    if (dirty && !window.confirm(copy
      ? 'Move unsaved edits to a new draft? The original will stay unchanged and the participant code will be cleared.'
      : 'Discard unsaved edits?')) return
    setDraft(next)
    setSelected(0)
    setDirty(copy)
    setMessage('')
    setTab('Researcher setup')
  }
  async function save() {
    if (!draft.name.trim() || saving) return
    setSaving(true)
    let study = prepareStudy(draft)
    const previous=studies.find(s=>s.id===study.id)
    if(previous?.protocol && JSON.stringify(previous.protocol)!==JSON.stringify(study.protocol)){
      study.versions=[...(previous.versions??[]),{at:previous.updatedAt,protocol:previous.protocol}]
    }
    try {
      if (saved) study = experiment(await saveStudy(study))
      else if (online) study = experiment(await saveStudy(study))
      else await createStudy(study)
      setStudies(list => [study, ...list.filter(s => s.id !== study.id)])
      setDraft(study)
      onSaved(study)
      setDirty(false)
      setMessage(online?'Temporary draft ready until reload.':'Draft saved on this device.')
    } catch {
      setMessage('Could not save. Your edits are still here. Check browser storage and try again.')
    } finally {
      setSaving(false)
    }
  }

  if (running) return <ParticipantRun study={running} close={() => setRunning(undefined)}
    saved={study => {
      if (online) {onResults(study);return}
      setDraft(study)
      setStudies(list => [study, ...list.filter(s => s.id !== study.id)])
      onSaved(study)
    }}/>

  if (preview) {
    const p = preview[step]
    return <section className="lab mx-auto max-w-3xl py-10 text-center">
      <div className="flex items-center justify-between">
        Participant preview · No recording
        <button onClick={() => setPreview(undefined)}>Exit preview</button>
      </div>
      <progress className="mt-6 w-full accent-primary" value={step+1} max={preview.length}/>
      <div className="py-24">
        <p className="text-muted">Phase {step+1} of {preview.length} · {time(p.seconds)}</p>
        <h1 className="my-5 text-3xl font-semibold">{p.name}</h1>
        <p className="whitespace-pre-wrap text-lg">{p.instructions}</p>
      </div>
      <button disabled={!step} onClick={() => setStep(step-1)}>Previous</button>
      <button className="primary ml-2" onClick={() => step+1 === preview.length ? setPreview(undefined) : setStep(step+1)}>
        {step+1 === preview.length ? 'Finish preview' : 'Next phase'}
      </button>
    </section>
  }

  return <fieldset disabled={saving} className="lab mx-auto min-w-0 max-w-[1440px] space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-[28px] font-semibold tracking-tight">Virtual Lab</h1>
        <p role="status" className="mt-1 text-muted">{message || (dirty ? 'Unsaved changes' : saved ? 'Saved draft' : 'New experiment')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Open draft" className="max-w-48" value={saved ? draft.id : ''} onChange={e => open(draftFor(studies.find(s => s.id === e.target.value)))}>
          <option value="">New experiment</option>
          {studies.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button onClick={() => open(draftFor())}><Plus/>New</button>
        <button disabled={!draft.name.trim()} onClick={() => open(duplicate(draft), true)}><Copy/>Use as template</button>
        <button className="primary" disabled={!draft.name.trim()} onClick={save}><Save/>Save draft</button>
        <button onClick={() => setRunning(demonstration())}>Try demo · 2–3 min</button>
        <button className="primary" disabled={!saved || dirty || !!errors.length} onClick={() => setRunning(draft)}>Run session</button>
      </div>
    </header>
    {online&&<p className="rounded-lg bg-primary-light p-3">Online lab · Drafts and results stay in this tab only. Reloading clears them. Downloads you choose to keep are separate.</p>}
    <p className="text-muted">Save a valid draft to run. Webcam estimates are experimental and optional. Calibration runs before the timed session until the signal passes or the participant skips it. External sensors are planning options only.</p>
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Protocol timeline</h2>
        <span className="measurement">{phases.length} phases · {phases.filter(isRecovery).length} recovery periods · {time(duration(phases))} planned</span>
      </div>
      <div className="mt-4 flex gap-1 overflow-x-auto py-2">
        {phases.map((p,i) => <button key={p.id} title={p.name + ' · ' + time(p.seconds)}
          className={'segment ' + tone(p)} style={{flexGrow: p.seconds}}
          aria-pressed={tab === 'Protocol builder' && selected === i}
          onClick={() => {setSelected(i); setTab('Protocol builder')}}>
          <strong>{i+1}</strong><span className="w-full truncate">{p.name}</span>{p.seconds}s
        </button>)}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <details className="text-muted"><summary className="cursor-pointer">{errors.length ? errors.length + ' items to review' : 'Protocol checks passed'}</summary>
          {errors.map(error => <p key={error}>{error}</p>)}
        </details>
        <div className="flex flex-wrap gap-2">
          <button disabled={!phases.length} onClick={() => {setStep(0); setPreview(orderedPhases(protocol, 0))}}><Eye/>{protocol.order === 'Randomized' ? 'Preview random order' : 'Preview'}</button>
          {protocol.order === 'Counterbalanced' && <button disabled={!phases.length} onClick={() => {setStep(0); setPreview(orderedPhases(protocol, 1))}}>Preview alternate order</button>}
        </div>
      </div>
    </section>
    <div className="flex gap-2">{['Researcher setup','Protocol builder'].map(t =>
      <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
    {tab === 'Researcher setup' ? <div className="grid gap-5 xl:grid-cols-2">
      <section className="space-y-4">
        <h2>Study details</h2>
        <label>Study name<input placeholder="Name this experiment" value={draft.name} onChange={e => edit({name:e.target.value})}/></label>
        <label>Description<textarea value={draft.description} onChange={e => edit({description:e.target.value})}/></label>
        <label>Research question<textarea value={draft.researchQuestion ?? ''} onChange={e => edit({researchQuestion:e.target.value})}/></label>
        <label>Hypothesis<textarea value={draft.hypothesis ?? ''} onChange={e => edit({hypothesis:e.target.value})}/></label>
      </section>
      <section className="space-y-4">
        <h2>Experiment design</h2>
        <label>Anonymous participant code (optional)<input placeholder="P001 · Avoid personal information" value={protocol.participantCode} onChange={e => configure({participantCode:e.target.value})}/></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Condition order<select value={protocol.order} onChange={e => configure({order:e.target.value as Protocol['order']})}>
            <option>Fixed</option><option>Randomized</option><option>Counterbalanced</option>
          </select></label>
          <label>Arithmetic difficulty<select value={protocol.difficulty} onChange={e => configure({difficulty:e.target.value as Protocol['difficulty']})}>
            <option>Easy</option><option>Moderate</option><option>Hard</option>
          </select></label>
        </div>
        <p className="text-muted">{phases.filter(isRecovery).map(p => templates[p.kind][0]).join(' → ') || 'No recovery periods'}.
          {' '}{protocol.order === 'Fixed' ? 'Use timeline order.' : protocol.order === 'Randomized' ? 'Choose forward or reverse at random.' : 'Alternate forward and reverse across participants.'}
          {' '}Edit cycles, durations and rating frequency in the protocol builder.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {(['deadline','inhale','exhale'] as const).map((key,i) =>
            <label key={key}>{['Answer limit','Inhale','Exhale'][i]} (s)
              <input type="number" min="1" max="60" value={(protocol[key] ?? [6,4,6][i]) || ''}
                onChange={e => configure({[key]: Number(e.target.value)})}/>
            </label>)}
        </div>
        <p className="text-muted">Insert an optional questionnaire in the builder. Enter one question per line in its instructions. Each uses a 0–10 scale.</p>
        <h2>Planned measurements</h2>
        {Object.entries(sources).map(([source, options]) => <div key={source}>
          <p className="mb-1 text-xs font-medium text-muted">{source}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">{options.map(m =>
            <label key={m}><input type="checkbox" checked={measurements.includes(m)}
              onChange={e => configure({measurements:e.target.checked ? [...measurements,m] : measurements.filter(x => x !== m)})}/> {m}</label>)}</div>
        </div>)}
      </section>
    </div> : <div className="grid gap-5 xl:grid-cols-[2fr_3fr]">
      <section>
        <h2>Phase sequence</h2>
        <div className="my-3 flex flex-wrap gap-2">
          <select aria-label="Phase to add" value={adding} onChange={e => setAdding(e.target.value as Kind)}>
            {kinds.map(k => <option key={k} value={k}>{templates[k][0]}</option>)}
          </select>
          <button onClick={() => {
            const at = phases.length ? selected+1 : 0
            configure({phases:phases.toSpliced(at,0,phase(adding))})
            setSelected(at)
          }}><Plus/>{current ? 'Insert after selected' : 'Add phase'}</button>
        </div>
        {phases.map((p,i) => <button key={p.id} className="mb-1 w-full justify-between" aria-pressed={selected === i} onClick={() => setSelected(i)}>
          <span>{i+1}. {p.name}</span><span>{p.seconds}s</span>
        </button>)}
      </section>
      {current && <section className="space-y-4 self-start xl:sticky xl:top-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto">Phase {selected+1}</h2>
          <button aria-label="Move earlier" disabled={!selected} onClick={() => move(selected-1)}><ArrowUp/></button>
          <button aria-label="Move later" disabled={selected === phases.length-1} onClick={() => move(selected+1)}><ArrowDown/></button>
          <button onClick={() => {
            configure({phases:phases.toSpliced(selected,1)})
            setSelected(Math.max(0,selected-1))
          }}><Trash2/>Remove</button>
        </div>
        <label>Phase type<select value={current.kind} onChange={e => {
          const next = phase(e.target.value as Kind)
          replace({...next,id:current.id,seconds:current.seconds})
        }}>{kinds.map(k => <option key={k} value={k}>{templates[k][0]}</option>)}</select></label>
        <label>Phase name<input value={current.name} onChange={e => replace({name:e.target.value})}/></label>
        <label>Duration in seconds<input type="number" min="1" max="86400" value={current.seconds || ''} onChange={e => replace({seconds:Math.max(0,Number(e.target.value))})}/></label>
        <label>Participant instructions<textarea rows={5} value={current.instructions} onChange={e => replace({instructions:e.target.value})}/></label>
      </section>}
    </div>}
  </fieldset>
}
