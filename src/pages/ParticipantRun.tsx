import {useEffect, useEffectEvent, useRef, useState} from 'react'
import {useCompanion} from '../phone/useCompanion'
import Preparation from './Preparation'
import {usePico} from '../lab/usePico'
import {useBand} from '../lab/useBand'
import {serial} from '../lab/pico'
import {online} from '../storage/host'
import {useCamera} from '../webcam/useCamera'
import LabResults from '../components/dashboard/LabResults'
import {begin, box, breathing, guide, inks, nback} from '../lab/run'
import NatureScene from '../components/NatureScene'
import type {Experiment} from '../lab/protocol'
import {saveRun} from '../storage/saveRun'

interface Props {
  study: Experiment
  close: () => void
  saved: (study: Experiment) => void
}

export default function ParticipantRun({study, close, saved}: Props) {
  const {protocol} = study
  const debrief = protocol.phases.find(item=>item.kind==='debrief')
  const video = useRef<HTMLVideoElement>(null)
  const legacy=protocol.webcamEngine==='legacy'
  const camera = useCamera(video,legacy)
  const phone=useCompanion()
  const pico = usePico()
  const band = useBand()
  const wantsBand = protocol.measurements.includes('EMG')
  const resumedAt = useRef(0)
  const [enabled,setEnabled]=useState(false)
  const requested = protocol.measurements.includes('Estimated heart rate')
  const run = useRef<ReturnType<typeof begin> | null>(null)
  const origin = useRef(0)
  const pauseTime = useRef(0)
  const [view, setView] = useState<ReturnType<ReturnType<typeof begin>['view']>>()
  const [status, setStatus] = useState('ready')
  const [recording, setRecording] = useState<ReturnType<typeof begin>>()
  const [paused, setPaused] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const [full, setFull] = useState(false)
  const [warning, setWarning] = useState('')
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    function changed() { setFull(Boolean(document.fullscreenElement)) }
    document.addEventListener('fullscreenchange', changed)
    return () => {
      document.removeEventListener('fullscreenchange', changed)
      node.close()
    }
  }, [])

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      setWarning('Full screen unavailable. You can continue in this window.')
    }
  }
  function exit() {
    phone.close()
    band.stop()
    pico.stop()
    camera.stop()
    if (full) void fullscreen()
    close()
  }
  function pause(reason: string) {
    if (pauseTime.current) return
    pauseTime.current = performance.now()
    camera.pause(true)
    phone.pause()
    setPaused(reason)
  }
  function stop() {
    if (status === 'running') pause('Stop requested')
    else if (status !== 'saving' && (status === 'ready' || status === 'sensor' || status === 'band' || status === 'camera' || status === 'saved' || protocol.demo ||
      window.confirm('Discard these unsaved responses?'))) exit()
  }

  function afterSetup() {
    if(wantsBand)return setStatus('band')
    afterBand()
  }
  function afterBand() {
    if(requested)setStatus('camera')
    else start()
  }
  function start(withCamera=false,withPhone=false) {
    run.current = begin(study)
    origin.current = performance.now()
    resumedAt.current=origin.current
    const elapsed=(at:number)=>pauseTime.current || at<resumedAt.current ? null : at-origin.current
    pico.start(run.current,elapsed)
    band.start(run.current,elapsed)
    if(!withPhone)phone.close()
    if(withPhone){
      setEnabled(true)
      phone.start(run.current,()=>pauseTime.current?null:performance.now()-origin.current)
    } else if (withCamera) {
      setEnabled(true)
      camera.start(run.current, () => pauseTime.current ? null : performance.now()-origin.current)
      run.current.session.events.push({id:crypto.randomUUID(), type:'camera-consent',timestampMs:0,description:'Optional webcam enabled after calibration'})
    } else {
      camera.stop()
      if(pico.state==='live')run.current.session.notes='Pico GSR enabled. Camera skipped.'
    }
    if(band.state==='live')run.current.session.notes=(withCamera||withPhone||pico.state==='live'?run.current.session.notes??'':'Camera skipped.')+' Neural Band EMG enabled.'
    setView(run.current.view(0))
    setStatus('running')
  }
  function tick(input?: number | string[]) {
    const active = run.current
    if (!active || pauseTime.current) return
    const now = performance.now() - origin.current
    camera.tick(now)
    phone.tick(now)
    active.update(now, input)
    setView(active.view(now))
    if (active.session.status === 'completed') {
      phone.close(now)
      band.stop()
      pico.stop()
      camera.stop()
      setRecording(active)
      setStatus('finished')
    }
  }
  const onTick=useEffectEvent(()=>tick())
  const onHidden=useEffectEvent(()=>pause('Tab hidden'))
  // Keyboard responses: 1–4 for ink colors, space for an n-back match.
  const onKey=useEffectEvent((e:KeyboardEvent)=>{
    const kind=run.current?.view(0).current?.kind
    if(paused||e.repeat||e.target instanceof HTMLInputElement)return
    if(kind==='stroop'&&/^[1-4]$/.test(e.key)){e.preventDefault();tick(Number(e.key)-1)}
    if(kind==='nback'&&e.key===' '){e.preventDefault();tick(1)}
  })
  useEffect(()=>{
    if(status!=='running')return
    const listener=(e:KeyboardEvent)=>onKey(e)
    window.addEventListener('keydown',listener)
    return ()=>window.removeEventListener('keydown',listener)
  },[status])
  useEffect(() => {
    if (status !== 'running') return
    const interval = window.setInterval(onTick, 40)
    function visibility() {
      if (document.hidden) onHidden()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [status])

  function resume() {
    const delay = performance.now() - pauseTime.current
    run.current?.interruption(pauseTime.current - origin.current, delay, paused)
    origin.current += delay
    resumedAt.current=performance.now()
    pauseTime.current = 0
    camera.pause(false)
    phone.resume()
    setPaused('')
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
  const square = box(view?.elapsed ?? 0, protocol.box ?? 4)
  const script = p?.kind === 'muscle' || p?.kind === 'scan' ? guide(p.kind, view?.elapsed ?? 0) : undefined
  return <dialog ref={dialog} onCancel={e => {e.preventDefault(); stop()}}
    className="lab m-0 h-dvh max-h-none w-screen max-w-none overflow-auto bg-white p-5 text-center text-foreground">
    <div className="mx-auto max-w-3xl">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-white py-3">
        <span className="text-muted">{protocol.demo ? 'Demo · Temporary' : 'BaseLine · Research'}</span>
        <button onClick={fullscreen}>{full ? 'Exit full screen' : 'Full screen'}</button>
        {status === 'running' && !paused && <button onClick={() => pause('Participant pause')}>Pause</button>}
        {status !== 'saving' && !paused && <button onClick={stop}>
          {status === 'ready' || status === 'saved' || (protocol.demo && status === 'finished') ? 'Exit' : 'Stop and discard'}
        </button>}
      </header>
      <p role="status" className="my-4 text-muted">{warning}</p>
      {paused && <div className="space-y-5">
        <h1 className="text-2xl font-semibold">Session paused</h1>
        <p>The timer is stopped. Withdrawing discards BaseLine responses from this session.</p>
        {band.state==='live' && <p>EMG recording is paused. Withdrawing also disconnects the band.</p>}
        <button className="primary" onClick={resume}>Resume session</button>
        <button className="ml-2" onClick={exit}>Withdraw and discard</button>
      </div>}
      {requested && <div inert={status!=='camera'} className={status==='camera' ? 'mx-auto max-w-xl space-y-4' : 'pointer-events-none fixed left-0 top-0 size-2 overflow-hidden opacity-0'}>
        <h1 className="text-2xl font-semibold">Optional webcam calibration</h1>
        <p>{phone.active?'Follow the instructions for the selected camera mode on your phone.':<>{protocol.phases.find(item=>item.kind==='calibration')?.instructions} Face a steady light.</>} You can start after 15 seconds even if no pulse is detected. No video or face landmarks are saved.</p>
        {phone.active && status!=='camera' ? null : phone.active ? <div className="space-y-3">
          <p role="status" className={/Generate a new QR|No pulse yet|Flashlight off/.test(phone.message)?'font-medium text-red-800':''}>{phone.message}</p>
          {phone.qr&&<>
            <img className="mx-auto w-60 max-w-full" src={phone.qr} alt="Scan to pair phone camera"/>
            <p>Use the same Wi-Fi. Keep this one-time code private. On iPhone, choose Allow camera and pair. Keep the phone page open.</p>
            {['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&<p role="alert">This address only works on this computer. Open BaseLine on a shared HTTPS address to pair a physical phone.</p>}
          </>}
          <button className="primary" disabled={!phone.ready} onClick={()=>start(false,true)}>Start with phone</button>
          <div className="flex flex-wrap justify-center gap-2">
            <button onClick={phone.pair}>New QR code</button>
            <button onClick={()=>phone.close()}>Use laptop instead</button>
            <button onClick={()=>start()}>Continue without camera</button>
          </div>
        </div> : <>
        <div className={camera.active ? 'relative mx-auto aspect-[4/3] max-w-sm overflow-hidden rounded-xl' : 'hidden'}>
          <video ref={video} muted playsInline className="h-full w-full object-fill"/>
          {!!camera.polys.length && <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
            {camera.polys.map((poly,i)=><polygon key={i} points={poly.map(p=>p.join(',')).join(' ')} fill="none" stroke="#5eead4" strokeWidth=".004"/>)}
          </svg>}
          {camera.boxes.map(([x,y,w,h],i)=><span key={i} className="absolute border-2 border-teal-300"
            style={{left:x/3.2+'%',top:y/2.4+'%',width:w/3.2+'%',height:h/2.4+'%'}}/>)}
        </div>
        {!legacy && !camera.active && <details className="text-sm">
          <summary>Optional local model comparison</summary>
          <p>Select compatible EfficientPhys.onnx or TSCAN.onnx files before enabling the camera. Model agreement is diagnostic only. Files stay in this tab.</p>
          <input aria-label="Local ONNX models" type="file" multiple accept=".onnx" onChange={e=>camera.setFiles(Array.from(e.target.files??[]))}/>
          {camera.files.some(f=>!['EfficientPhys.onnx','TSCAN.onnx'].includes(f.name)) && <p role="alert">Unrecognized filenames will be ignored.</p>}
        </details>}
        {camera.devices.length>0 && <select aria-label="Camera" value={camera.selected} onChange={e=>camera.open(e.target.value)}>
          {camera.devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera '+(i+1)}</option>)}
        </select>}
        {camera.active&&<>
          <progress className="w-full accent-primary" aria-label="Calibration time" max={15} value={camera.ready?15:15-camera.remaining}/>
          {!legacy && <p className="text-sm text-muted">PulseLab V2 · {Math.floor(camera.progress*100)}% of initial pulse window collected</p>}
          <p className={'font-semibold '+({'Good':'text-green-800','Moderate':'text-yellow-800','Weak':'text-orange-800'}[camera.quality]??'text-red-800')}>
            {camera.quality}{!camera.ready && camera.remaining>0 && ' · Start available in '+camera.remaining+'s'}
          </p>
          {!camera.ready && !camera.remaining && <p role="alert" className="text-orange-900">Heart rate may be missing. Tracking will continue and unreliable estimates will be excluded. Your other responses will still be recorded.</p>}
        </>}
        <p role="status">{camera.message}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {!legacy && !camera.active && <button onClick={()=>{camera.stop();phone.pair()}}>Use phone camera</button>}
          {!camera.active && <button className="primary" onClick={()=>camera.open()}>I agree · Enable camera</button>}
          {camera.active && <button className="primary" disabled={!camera.ready && camera.remaining>0} onClick={()=>start(true)}>Start with webcam</button>}
          {camera.active && <button onClick={()=>camera.open(camera.selected)}>Retry calibration</button>}
          <button onClick={()=>start()}>Continue without camera</button>
        </div>
        {!legacy&&!camera.active&&<p className="text-muted">On the phone, choose Face camera or Fingertip pulse with a compatible rear flashlight. PeerJS handles pairing. Only derived measurements and status travel directly to this laptop.</p>}
        </>}
      </div>}
      {status==='band' && <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold">Optional muscle activity · Meta Neural Band</h1>
        <p>Wear your enrolled band and turn it on. Approve the Windows prompt to temporarily disconnect Bluetooth accessories and close Samsung Find. Use the built-in keyboard and trackpad. Both are restored after the session.</p>
        <p>BaseLine processes eight EMG channels locally. The helper keeps raw samples in memory and stops automatically after the session.</p>
        {online && <p>First use on Windows requires Enable-Hosted-NeuralBand.cmd. Allow the helper and local network prompts.</p>}
        {band.state==='idle'||band.state==='lost'?<div className="flex flex-wrap justify-center gap-3">
          <button className="primary" onClick={()=>void band.connect()}>I agree · Connect Neural Band</button>
          <button onClick={()=>void band.connect(true)}>Preview simulated signals</button>
        </div>:<button onClick={band.stop}>Disconnect Neural Band</button>}
        {band.levels.length>0 && <div className="grid grid-cols-4 gap-2 text-sm">
          {band.levels.map((v,i)=><div key={i} className="rounded border p-2">Ch {i+1}<br/>{v===null?'Check contact':v.toFixed(1)+' counts'}</div>)}
        </div>}
        {band.state==='live' && <button className="primary" onClick={afterBand}>Continue with Neural Band</button>}
        <button onClick={()=>{band.stop();afterBand()}}>Continue without Neural Band</button>
      </div>}
      {band.message && <p role="status" className={band.state==='lost'?'text-red-800':'text-sm'}>{band.message}</p>}
      {status==='sensor' && <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold">Optional skin conductance</h1>
        <p>Connect only the dedicated MicroPython Pico with the calibrated GSR sensor on GP26. Connecting interrupts its running program and starts a temporary 30-minute sampler.</p>
        <p>Use only an approved, electrically isolated setup for human recordings. Keep electrodes off during connection. Skip if unsure.</p>
        <p>Experimental range 2.00–9.53 µS. The calibration requires the original sensor, screw setting and supply. Outside this range only raw counts are saved.</p>
        {pico.state==='live' && <figure className="rounded-lg border border-border p-3">
          <figcaption>Skin conductance · last 15 seconds · preview only</figcaption>
          <svg viewBox="0 0 500 108" className="w-full" role="img" aria-label="Conductance preview from 2 to 10 microsiemens">
            {[2,6,10].map(n=><g key={n} transform={'translate(0 '+(126-12*n)+')'}>
              <text x="0" y="4" fontSize="11">{n}</text>
              <path d="M24 0H500" stroke="#dce6e5"/>
            </g>)}
            <path fill="none" stroke="currentColor" className="text-primary" strokeWidth="2"
              d={pico.trace.map(({at,g},i,points)=>g===null?'':((points[i-1]?.g!=null && at-points[i-1].at<500?'L':'M')+
                (499-(points.at(-1)!.at-at)*475/15000)+' '+(126-12*g))).join(' ')}/>
          </svg>
        </figure>}
        {serial() ? <div className="flex flex-wrap justify-center gap-2">
          {pico.state==='live' ? <button className="primary" onClick={afterSetup}>Continue with Pico</button> :
            <button className="primary" disabled={pico.state==='connecting'} onClick={pico.connect}>I agree · Connect Pico</button>}
        </div> : <p role="alert">USB serial unavailable. Try desktop Chrome or Edge on HTTPS or localhost.</p>}
        <button onClick={()=>{pico.stop();afterSetup()}}>Continue without sensor</button>
      </div>}
      {pico.message && <p className="my-3 text-sm">{status==='sensor'||pico.state==='lost'?pico.message:'Skin conductance · Pico connected'}</p>}
      {status === 'camera' ? null : status === 'ready' ? <Preparation study={study} start={()=>protocol.measurements.includes('EDA') ? setStatus('sensor') : afterSetup()}/> : p && view ?
        <div hidden={!!paused} key={p.id} className="mt-8 space-y-6">
          <progress className="w-full accent-primary" max={view.count} value={view.position+1}/>
          <div className="measurement text-muted">Phase {view.position+1} of {view.count} · {view.remaining}s remaining</div>
          <h1 aria-live="polite" className="text-3xl font-semibold">{p.name}</h1>
          {enabled && <p className={phone.active&&/Phone disconnected|Flashlight off|on hold/.test(phone.message)?'text-red-800':'text-muted'}>{phone.active ? phone.message : camera.active ? legacy?'Webcam enabled · Estimates may have gaps':camera.message : 'Webcam disconnected · Continuing without video'}</p>}
          <progress className="w-full accent-primary" aria-label="Phase progress" max={p.seconds} value={view.elapsed/1000}/>
          {p.kind !== 'questionnaire' && <p className="whitespace-pre-wrap text-lg">{p.instructions}</p>}
          {p.kind === 'arithmetic' && view.task && <form key={view.trialStart} className="space-y-4" onSubmit={e => {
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
          {p.kind === 'stroop' && view.task && <div key={view.trialStart} className="space-y-4">
            <p className="text-6xl font-bold tracking-wide" style={{color:inks[view.ink]?.[1]}}>{view.task}</p>
            <p className="measurement">Answer within {view.answerSeconds.toFixed(1)}s · keys 1–4</p>
            <div className="flex flex-wrap justify-center gap-2">
              {inks.map(([name],i)=><button key={name} className="min-w-24" onClick={()=>tick(i)}>{i+1} · {name}</button>)}
            </div>
            <p role="status">{view.feedback}</p>
          </div>}
          {p.kind === 'nback' && view.task && <div className="space-y-4">
            <p className="text-sm text-muted">Match = same letter as {nback[protocol.difficulty].n === 1 ? 'the previous one' : nback[protocol.difficulty].n + ' letters back'}</p>
            <p key={view.trialStart} className="measurement text-7xl font-semibold">{view.task}</p>
            <button className="primary" disabled={view.pressed} onClick={()=>tick(1)}>{view.pressed ? 'Match recorded' : 'Match · space'}</button>
            <p role="status">{view.feedback}</p>
          </div>}
          {p.kind === 'subtraction' && <div className="space-y-3" aria-live="polite">
            <p className="text-muted">Speak aloud · no typing</p>
            <p className="measurement text-5xl font-medium">{view.counting.from} − {view.counting.step}</p>
            <p className="text-lg">Count down from {view.counting.from}, subtracting {view.counting.step} each time</p>
            <p className="h-7 text-lg font-semibold text-red-800">{view.hurry && 'Please go faster'}</p>
          </div>}
          {p.kind === 'speech' && <div className="mx-auto max-w-lg space-y-3 rounded-xl border border-border p-6">
            <p className="text-muted">Your topic · prepare silently</p>
            <p className="text-2xl font-medium">{view.topic}</p>
          </div>}
          {p.kind === 'box' && <div className="relative mx-auto size-60">
            <div className="absolute inset-4 rounded-lg border-2 border-teal-300 bg-teal-50"/>
            <span className="absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary motion-reduce:hidden"
              style={{left:'calc(1rem + ' + square.x + ' * (100% - 2rem))',top:'calc(1rem + ' + square.y + ' * (100% - 2rem))'}}/>
            <span className="absolute inset-0 grid place-items-center text-xl font-medium text-primary">{square.cue} · {square.seconds}s</span>
          </div>}
          {script && <div className="mx-auto max-w-lg space-y-3">
            {script.cue && <p className={'text-2xl font-semibold ' + (script.cue === 'Tense' ? 'text-amber-800' : 'text-primary')}>{script.cue} · {script.seconds}s</p>}
            <p className="text-2xl">{script.step}</p>
          </div>}
          {p.kind === 'nature' && <NatureScene elapsed={view.elapsed}/>}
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
          <h1 className="text-3xl font-semibold">{debrief?.name ?? 'Session complete'}</h1>
          {debrief && <p className="whitespace-pre-wrap">{debrief.instructions}</p>}
          {recording && <LabResults session={recording.session} signals={recording.signals}/>}
          {status === 'error' && <p role="alert">Unable to save. Check browser storage and whether the study changed in another tab.</p>}
          {protocol.demo ? <button className="primary" onClick={exit}>Finish demo</button> : status === 'saved' ? <button className="primary" onClick={exit}>Saved · Return to lab</button> :
            <button className="primary" disabled={status === 'saving'} onClick={persist}>Save session on this device</button>}
        </div>}
    </div>
  </dialog>
}
