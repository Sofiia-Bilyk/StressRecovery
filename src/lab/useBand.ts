import {useEffect,useRef,useState} from 'react'
import {appendBand,bandClock,bandSignal,type BandWindow,type Snapshot} from './band'
import type {begin} from './run'

export function useBand(){
  const link=useRef<AbortController|null>(null)
  const save=useRef<((w:BandWindow)=>void)|null>(null)
  const reportLoss=useRef<(()=>void)|null>(null)
  const [state,setState]=useState<'idle'|'waiting'|'live'|'demo'|'lost'>('idle')
  const [message,setMessage]=useState('')
  const [levels,setLevels]=useState<BandWindow['channels']>([])
  useEffect(()=>{
    const cancel=()=>link.current?.abort()
    window.addEventListener('pagehide',cancel)
    return ()=>{cancel();window.removeEventListener('pagehide',cancel)}
  },[])
  function stop(){
    link.current?.abort()
    link.current=null
    save.current=null
    reportLoss.current=null
    setState('idle')
    setMessage('')
    setLevels([])
  }
  async function connect(preview=false){
    const code=crypto.randomUUID()
    const endpoint='http://127.0.0.1:4789'
    const headers={Authorization:'Bearer '+code}
    const hosted=location.origin==='https://stress-recovery.vercel.app'
    stop()
    const controller=new AbortController()
    link.current=controller
    const {signal}=controller
    const sync=bandClock()
    let last=performance.now(),received=false
    setState('waiting')
    setMessage('Starting the local helper. Allow browser prompts for the helper and local network.')
    signal.addEventListener('abort',()=>{
      void fetch(endpoint+'/stop',{method:'POST',headers,keepalive:true,redirect:'error',credentials:'omit'}).catch(()=>{})
    },{once:true})
    try{
      if(hosted)location.href='baseline-neuralband://launch'
      else {
        const launch=await fetch('/__band/launch',{method:'POST',headers:{'X-BaseLine-Band':'launch'},signal,redirect:'error'})
        if(launch.status!==204)throw Error('Use the Windows BaseLine server with Anaconda installed.')
      }
      let started=false
      while(!signal.aborted){
        const before=performance.now()
        const response=await fetch(endpoint+(started?'/emg':preview?'/preview':'/connect'),{
          method:started?'GET':'POST',headers,signal:AbortSignal.any([signal,AbortSignal.timeout(3000)]),
          redirect:'error',cache:'no-store',credentials:'omit',
        }).catch(()=>null)
        if(!response){
          if(started||performance.now()-last>15000)throw Error('Cannot reach the helper. Check local network permission and Windows setup.')
          await new Promise(resolve=>setTimeout(resolve,350))
          continue
        }
        if(!started && response.status===410 && performance.now()-last<5000 && !hosted){
          await fetch('/__band/launch',{method:'POST',headers:{'X-BaseLine-Band':'launch'},signal,redirect:'error'})
          continue
        }
        if(response.status===409)throw Error('The band is in use. Disconnect the other session and retry.')
        if(!response.ok)throw Error('Close any standalone reader and reconnect.')
        if(!started)setMessage(preview?'Starting synthetic preview…':'Approve the Bluetooth handoff on this laptop. Keep the band powered on and nearby.')
        started=true
        const snapshot:Snapshot & {error?:string}=await response.json()
        if(snapshot.error)throw Error(snapshot.error)
        if(snapshot.demo!==preview)throw Error('Unexpected band mode. Please reconnect.')
        if(signal.aborted)return
        const now=performance.now()
        const windows=sync(snapshot,before,now)
        if(windows.length){
          received=true
          last=now
          if(save.current){
            if(snapshot.demo)throw Error('Demo stream blocked.')
            windows.forEach(save.current)
          }else{
            setLevels(windows.at(-1)!.channels)
            setState(snapshot.demo?'demo':'live')
            setMessage(snapshot.demo?'Synthetic preview only. Disconnect before connecting a real band.':'Neural Band connected')
          }
        }else if(now-last>(received?2000:100000))throw Error('No recent EMG samples. Check the reader.')
        await new Promise(resolve=>setTimeout(resolve,100))
      }
    }catch(error){
      if(signal.aborted)return
      controller.abort()
      reportLoss.current?.()
      setLevels([])
      setState('lost')
      setMessage(error instanceof Error && error.name==='Error'?error.message:'Check Windows helper setup and local network permission.')
    }
  }
  function start(run:ReturnType<typeof begin>,elapsed:(at:number)=>number|null){
    if(state!=='live')return
    const signal=bandSignal(run.session.id)
    reportLoss.current=()=>{
      const t=elapsed(performance.now())??signal.timestampsMs.at(-1)??0
      run.session.events.push({id:crypto.randomUUID(),type:'emg-disconnected',timestampMs:t,description:'Neural Band stream lost'})
    }
    run.session.events.push({id:crypto.randomUUID(),type:'emg-consent',timestampMs:0,description:'Optional Neural Band EMG enabled'})
    save.current=w=>{
      if(appendBand(signal,run.session.phases,w,elapsed)&&signal.timestampsMs.length===1)run.signals.push(signal)
    }
  }
  return {state,message,levels,connect,start,stop}
}
