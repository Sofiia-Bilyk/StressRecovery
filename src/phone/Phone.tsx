import {useEffect,useEffectEvent,useRef,useState} from 'react'
import {useCamera} from '../webcam/useCamera'
import {useFingertip} from './useFingertip'
import {link,type Link} from './link'
import {fromLaptop,packet} from './protocol'

export default function Phone({token}:{token:string}){
  const video=useRef<HTMLVideoElement>(null)
  const face=useCamera(video)
  const fingertip=useFingertip(video)
  const [mode,setMode]=useState<'face'|'fingertip'>('face')
  const selected=useRef(mode)
  const camera=mode==='face'?face:fingertip
  // Pairing can precede camera selection. Resolve the mode when a command arrives.
  function currentCamera(){return selected.current==='face'?face:fingertip}
  const [opening,setOpening]=useState(false)
  const [stage,setStage]=useState<'invite'|'pairing'|'setup'|'running'|'paused'|'done'>('invite')
  const session=useRef<Link|null>(null)
  const stopped=useRef(false)
  const paused=useRef(false)
  const started=useRef(false)
  const valid=/^[a-f0-9-]{36}\.[A-Za-z0-9+/]{43}$/.test(token)
  const [error,setError]=useState({reason:'',duringRun:false})
  function finish(reason=''){
    if(stopped.current)return
    stopped.current=true
    session.current?.close()
    currentCamera().stop()
    setError({reason,duringRun:started.current})
    setStage('done')
  }
  function connect(){
    if(session.current||stopped.current)return
    setStage('pairing')
    try{
      session.current=link(token,false,()=>setStage('setup'),data=>{
        const parsed=fromLaptop.safeParse(data)
        if(!parsed.success||stopped.current)return
        const msg=parsed.data
        if(msg.kind==='finished'){
          finish()
        }else if(msg.kind==='ping'){
          session.current?.send({kind:'pong',sent:msg.sent,at:performance.now()})
        }else if(msg.kind==='pause'){
          paused.current=true
          currentCamera().pause(true)
          setStage('paused')
        }else{
          started.current=true
          paused.current=false
          currentCamera().transmit(()=>paused.current?null:performance.now()-msg.origin,r=>{
            const value=packet(r,msg.epoch)
            if(value&&!paused.current)session.current?.send(value)
          })
          currentCamera().pause(false)
          setStage('running')
        }
      },finish)
    }catch{finish('Pairing unavailable. Open a fresh link directly in Safari or Chrome.')}
  }
  async function cameraFirst(){
    setOpening(true)
    const ok=await camera.open()
    setOpening(false)
    if(ok&&!stopped.current)connect()
  }
  const endOnLoss=useEffectEvent(()=>finish(camera.message||'Camera access ended.'))
  useEffect(()=>{
    if(stage!=='running'&&stage!=='paused'&&stage!=='setup')return
    let released=false,lock:WakeLockSentinel|undefined
    void navigator.wakeLock?.request('screen').then(result=>{
      if(released)void result.release()
      else lock=result
    }).catch(()=>{})
    return ()=>{released=true;void lock?.release()}
  },[stage])
  const hide=useEffectEvent(()=>{if(document.hidden&&(session.current||camera.active||opening))finish('The phone page was hidden. Keep this page open while pairing and recording.')})
  useEffect(()=>{
    const onHide=()=>hide()
    document.addEventListener('visibilitychange',onHide)
    return ()=>{document.removeEventListener('visibilitychange',onHide);session.current?.close()}
  },[])
  useEffect(()=>{
    if(stage!=='setup'&&stage!=='running')return
    const message=camera.active?camera.quality+' · '+camera.message:camera.message||'Enable the camera on your phone.'
    const weak=stage==='setup'&&camera.active&&!camera.ready&&camera.remaining===0
    session.current?.send({kind:'status',mode,message:weak?'No pulse yet. Starting now may leave gaps. '+camera.message:stage==='running'&&camera.active?camera.message:message,
      startable:camera.active&&(camera.ready||camera.remaining===0)})
    if(started.current&&!camera.active)endOnLoss()
  },[stage,mode,camera.active,camera.ready,camera.remaining,camera.message,camera.quality])
  return <main className="lab mx-auto max-w-md space-y-4 p-5 text-center">
    <p className="font-semibold text-primary">BaseLine · Virtual Lab</p>
    <h1 className="text-2xl font-semibold">Phone camera</h1>
    {!valid?<p role="alert">Invalid link. Scan a fresh code from your laptop.</p>:
      stage==='done'?(error.reason?<div className="space-y-3">
        <p role="alert" className="font-medium text-red-800">{error.reason}</p>
        <p>Camera off. {error.duringRun?'Check the laptop for the session status. Camera measurements stop here.':'On the laptop select New QR code. Scan it and choose Allow camera and pair. Use the same private Wi-Fi.'}</p>
      </div>:<p role="status">Connection ended. Camera off. Return to the laptop.</p>):<>
        <div className={camera.active&&stage!=='paused'?'relative overflow-hidden rounded-xl':'hidden'}>
          <video ref={video} muted playsInline className="mx-auto max-h-[32dvh] w-full object-contain" style={{transform:mode==='face'?'scaleX(-1)':undefined}}/>
        </div>
      {(stage==='invite'||stage==='setup')&&!camera.active&&<label className="block">
        Measurement mode <select value={mode} disabled={opening} onChange={e=>{
          const choice=e.target.value==='fingertip'?'fingertip':'face'
          selected.current=choice
          setMode(choice)
        }}>
          <option value="face">Face camera</option>
          <option value="fingertip">Fingertip pulse · rear camera and flashlight</option>
        </select>
      </label>}
      {mode==='fingertip'&&stage!=='paused'&&<p>
        {stage!=='running'&&'Try each rear lens until your fingertip fills the preview with red or orange. '}
        Rest your hand and lightly cover the active lens with the pad of your finger, extending toward the light. Lift your finger if it feels warm.
      </p>}
      {stage==='invite'&&<>
        <p>Only join a session you recognize. PeerJS helps connect the devices. Your phone processes video locally and shares pulse measurements, signal quality and timing with the paired laptop. No video or audio is sent.</p>
        <p>On iPhone, enabling the camera first may help the browser find the laptop. The camera stays local and stops if pairing fails.</p>
        <div><button className="primary" disabled={opening} onClick={cameraFirst}>Allow camera and pair</button></div>
        {camera.message&&<p role="status">{camera.message}</p>}
        <button disabled={opening} onClick={connect}>Pair with laptop</button>
        <p>Use this option to pair before granting camera access.</p>
      </>}
      {stage==='pairing'&&<p>Connecting… Keep both devices on the same Wi-Fi.</p>}
      {(stage==='setup'||stage==='running'||stage==='paused')&&<>
        <p className="font-semibold" role="status">{stage==='running'?'Recording · follow the laptop':stage==='paused'?'Paused by laptop':camera.active?'Paired · calibrating camera':'Paired · set up your camera'}</p>
        {stage!=='paused'&&<p>{camera.message}</p>}
        {stage!=='paused'&&mode==='fingertip'&&fingertip.lightOff&&<button onClick={fingertip.retryLight}>Retry flashlight</button>}
        {stage==='setup'&&(!camera.active?
          <button className="primary" disabled={opening} onClick={async()=>{
            setOpening(true)
            await camera.open()
            setOpening(false)
          }}>I agree · Enable phone camera</button>:
          <p className={!camera.ready&&!camera.remaining?'text-red-800':''}>{camera.quality} · {camera.ready?'Start the session on the laptop.':camera.remaining?'Hold still · '+camera.remaining+'s remaining':'Wait for a signal if you need heart rate. Starting now may leave gaps.'}</p>)}
        <p>{mode==='face'&&'Prop up the phone facing you in steady light. '}Keep this page visible and the screen awake. Switching apps ends the connection.</p>
      </>}
      {stage!=='invite'&&<button onClick={()=>finish()}>Disconnect phone</button>}
    </>}
  </main>
}
