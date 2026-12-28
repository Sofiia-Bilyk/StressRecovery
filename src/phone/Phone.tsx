import {useEffect,useEffectEvent,useRef,useState} from 'react'
import {useCamera} from '../webcam/useCamera'
import {link,type Link} from './link'
import {fromLaptop,packet} from './protocol'

export default function Phone({token}:{token:string}){
  const video=useRef<HTMLVideoElement>(null)
  const camera=useCamera(video)
  const [opening,setOpening]=useState(false)
  const [stage,setStage]=useState<'invite'|'pairing'|'setup'|'running'|'paused'|'done'>('invite')
  const session=useRef<Link|null>(null)
  const stopped=useRef(false)
  const paused=useRef(false)
  const started=useRef(false)
  const valid=/^[a-f0-9-]{36}\.[A-Za-z0-9+/]{43}$/.test(token)
  function finish(){
    if(stopped.current)return
    stopped.current=true
    session.current?.close()
    camera.stop()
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
        if(msg.kind==='ping'){
          session.current?.send({kind:'pong',sent:msg.sent,at:performance.now()})
        }else if(msg.kind==='pause'){
          paused.current=true
          camera.pause(true)
          setStage('paused')
        }else{
          started.current=true
          paused.current=false
          camera.transmit(()=>paused.current?null:performance.now()-msg.origin,r=>{
            const value=packet(r,msg.epoch)
            if(value&&!paused.current)session.current?.send(value)
          })
          camera.pause(false)
          setStage('running')
        }
      },finish)
    }catch{finish()}
  }
  const endOnLoss=useEffectEvent(()=>finish())
  useEffect(()=>{
    if(stage!=='running'&&stage!=='paused'&&stage!=='setup')return
    let released=false,lock:WakeLockSentinel|undefined
    void navigator.wakeLock?.request('screen').then(result=>{
      if(released)void result.release()
      else lock=result
    }).catch(()=>{})
    return ()=>{released=true;void lock?.release()}
  },[stage])
  const hide=useEffectEvent(()=>{if(document.hidden&&session.current)finish()})
  useEffect(()=>{
    const onHide=()=>hide()
    document.addEventListener('visibilitychange',onHide)
    return ()=>{document.removeEventListener('visibilitychange',onHide);session.current?.close()}
  },[])
  useEffect(()=>{
    if(stage!=='setup'&&stage!=='running')return
    const message=camera.active?camera.quality+' · '+camera.message:camera.message||'Enable the camera on your phone.'
    session.current?.send({kind:'status',message:stage==='running'&&camera.active?camera.message:message,
      startable:camera.active&&(camera.ready||camera.remaining===0)})
    if(started.current&&!camera.active)endOnLoss()
  },[stage,camera.active,camera.ready,camera.remaining,camera.message,camera.quality])
  return <main className="lab mx-auto max-w-md space-y-4 p-5 text-center">
    <p className="font-semibold text-primary">BaseLine · Virtual Lab</p>
    <h1 className="text-2xl font-semibold">Phone camera</h1>
    {!valid?<p role="alert">Invalid link. Scan a fresh code from your laptop.</p>:
      stage==='done'?<p role="status">Connection ended. Camera off. Return to the laptop.</p>:<>
      {stage==='invite'&&<>
        <p>Only join a session you recognize. PeerJS helps connect the devices. Your phone processes video locally and shares pulse measurements, signal quality and timing with the paired laptop. No video or audio is sent.</p>
        <button className="primary" onClick={connect}>Pair with laptop</button>
      </>}
      {stage==='pairing'&&<p>Connecting… Keep both devices on the same Wi-Fi.</p>}
      {(stage==='setup'||stage==='running'||stage==='paused')&&<>
        <p className="font-semibold" role="status">{stage==='running'?'Recording · follow the laptop':stage==='paused'?'Paused by laptop':'Paired · set up your camera'}</p>
        <div className={camera.active&&stage!=='paused'?'relative overflow-hidden rounded-xl':'hidden'}>
          <video ref={video} muted playsInline className="mx-auto max-h-[45dvh] w-full object-contain" style={{transform:'scaleX(-1)'}}/>
        </div>
        {stage!=='paused'&&<p>{camera.message}</p>}
        {stage==='setup'&&(!camera.active?
          <button className="primary" disabled={opening} onClick={async()=>{
            setOpening(true)
            await camera.open()
            setOpening(false)
          }}>I agree · Enable phone camera</button>:
          <p>{camera.quality} · {camera.ready||!camera.remaining?'Start the session on the laptop.':'Hold still · '+camera.remaining+'s remaining'}</p>)}
        <p>Prop up the phone facing you in steady light. Keep this page visible and the screen awake. Switching apps ends the connection.</p>
      </>}
      {stage!=='invite'&&<button onClick={finish}>Disconnect phone</button>}
    </>}
  </main>
}
