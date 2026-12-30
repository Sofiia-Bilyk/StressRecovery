import {useEffect,useRef,useState} from 'react'
import type {begin} from '../lab/run'
import {v2Recorder} from '../webcam/v2/record'
import type {Link} from './link'
import {fromPhone} from './protocol'

function hostSession(update:(message:string,ready:boolean,qr?:string)=>void){
  let mode:'face'|'fingertip'='face'
  let channel:Link|undefined
  let ended=false,timer=0,epoch=0,paused=false
  let recorder:ReturnType<typeof v2Recorder>|undefined
  let elapsed:(()=>number|null)|undefined
  let lastSync=0
  let offset=0,calibrated=false,canStart=false,info='Synchronizing phone clock…'
  const samples:{rtt:number;delta:number}[]=[]
  let run:ReturnType<typeof begin>|undefined
  let lastElapsed=0
  function recordIssue(description:string) {
    run?.session.events.push({id:crypto.randomUUID(),timestampMs:elapsed?.()??lastElapsed,type:'phone-interruption',description})
  }
  function shutdown(complete=false){
    if(ended)return
    ended=true
    clearInterval(timer)
    if(complete && channel){
      // Give the encrypted end message time to reach the phone before closing WebRTC.
      channel.send({kind:'finished'})
      window.setTimeout(channel.close,1000)
    }else channel?.close()
  }
  function failed(reason:string){
    if(ended)return
    recordIssue(reason)
    shutdown()
    update(recorder?'Phone disconnected · '+reason+' Camera data will be missing.':reason+' Generate a new QR code and try Allow camera and pair.',false,'')
  }
  function resync(){
    samples.length=0
    if(!calibrated)return
    calibrated=false
    recordIssue('Phone timing uncertain. Waiting for fresh clock samples.')
    update('Synchronizing phone clock… Camera measurements are on hold.',false)
  }
  function receive(data:unknown){
    if(ended)return
    if(data==='connecting'){
      update('Phone detected · establishing a private connection…',false,'')
      return
    }
    if(data==='paired'){
      update('Phone paired · enable its camera to continue.',false,'')
      lastSync=performance.now()
      const ping=()=>{
        if(performance.now()-lastSync>8000)resync()
        channel?.send({kind:'ping',sent:performance.now()})
      }
      ping()
      timer=window.setInterval(ping,1000)
      return
    }
    const parsed=fromPhone.safeParse(data)
    if(!parsed.success)return
    const msg=parsed.data
    if(performance.now()-lastSync>8000)resync()
    if(msg.kind==='pong'){
      const now=performance.now(),rtt=now-msg.sent
      if(rtt<0||rtt>200)return
      lastSync=now
      samples.push({rtt,delta:msg.at-(now+msg.sent)/2})
      if(samples.length>10)samples.shift()
      const best=samples.reduce((a,b)=>a.rtt<b.rtt?a:b)
      if(!recorder||paused||!calibrated)offset=best.delta
      else if(Math.abs(best.delta-offset)>100){resync();return}
      const recovering=!calibrated && recorder && !paused
      calibrated=samples.length>=3
      if(recovering && calibrated)resume()
    }else if(msg.kind==='status'){
      mode=msg.mode
      canStart=msg.startable
      info=(mode==='fingertip'?'Fingertip pulse · ':'')+msg.message
    }else{
      const t=elapsed?.()
      if(calibrated&&!paused&&msg.epoch===epoch&&t!=null)recorder?.write(msg.value,t)
      return
    }
    const waiting=recorder?'Synchronizing phone clock… Camera measurements are on hold.':'Synchronizing phone clock…'
    update(calibrated?info:waiting,calibrated&&canStart)
  }
  async function pair(){
    try{
      const [{invitation,link},{default:QR}]=await Promise.all([import('./link'),import('qrcode')])
      if(ended)return
      const token=invitation()
      const qr=await QR.toDataURL(location.origin+location.pathname+'#phone='+token,{width:320,margin:4})
      if(!ended)channel=link(token,true,()=>{if(!ended)update('Scan with your phone within two minutes.',false,qr)},receive,failed)
    }catch{failed('Cannot create a pairing link. Open BaseLine over HTTPS.')}
  }
  function resume(){
    paused=false
    if(!calibrated||ended)return
    const t=elapsed?.()
    if(t==null)return
    if(epoch)recorder?.gap(t)
    channel?.send({kind:'start',epoch:++epoch,origin:performance.now()-t+offset})
  }
  void pair()
  return {
    start(activeRun:ReturnType<typeof begin>,clock:()=>number|null){
      if(ended||!calibrated||!canStart)return
      run=activeRun
      elapsed=clock
      recorder=v2Recorder(run,[],mode)
      run.session.events.push({id:crypto.randomUUID(),type:'camera-consent',timestampMs:0,description:(mode==='face'?'Phone camera · PulseLab V2':'Phone fingertip · contact PPG')+' · derived measurements only'})
      resume()
    },
    tick(t:number){lastElapsed=t;recorder?.tick(t)},
    pause(){paused=true;channel?.send({kind:'pause'})},
    resume,
    close(t?:number){if(t!=null)recorder?.finish(t);shutdown(t!=null&&!!recorder)},
  }
}

export function useCompanion(){
  const session=useRef<ReturnType<typeof hostSession>|null>(null)
  const [state,setState]=useState({message:'',ready:false,qr:''})
  const [active,setActive]=useState(false)
  useEffect(()=>()=>session.current?.close(),[])
  function pair(){
    session.current?.close()
    setActive(true)
    setState({message:'Creating a private pairing code…',ready:false,qr:''})
    session.current=hostSession((message,ready,qr)=>setState(old=>({message,ready,qr:qr??old.qr})))
  }
  function close(t?:number){
    session.current?.close(t)
    session.current=null
    setActive(false)
  }
  return {...state,active,pair,close,
    start:(run:ReturnType<typeof begin>,clock:()=>number|null)=>session.current?.start(run,clock),
    tick:(t:number)=>session.current?.tick(t),
    pause:()=>session.current?.pause(),resume:()=>session.current?.resume()}
}
