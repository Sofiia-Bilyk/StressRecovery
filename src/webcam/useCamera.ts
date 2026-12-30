import {useCallback, useEffect, useRef, useState, type RefObject} from 'react'
import type {begin} from '../lab/run'
import {RegionalPulse,grade} from './pulse'
import {v2Recorder,type Reading} from './v2/record'
import type {pipeline} from './v2/pipeline'
import {recorder} from './record'
import {preferences} from '../research/preferences'
import {lockWhenSettled} from './cameraControl'

export function attachCameraStream(element: HTMLVideoElement, stream: MediaStream|null) {
  element.srcObject=stream
}

export function useCamera(video: RefObject<HTMLVideoElement|null>,legacy=false) {
  const remote=useRef<((r:Reading)=>void)|null>(null)
  const v2=useRef<ReturnType<typeof pipeline>|null>(null)
  const recording=useRef<ReturnType<typeof v2Recorder>|null>(null)
  const [files,setFiles]=useState<File[]>([])
  const [polys,setPolys]=useState<number[][][]>([])
  const [progress,setProgress]=useState(0)
  const cleanup=useRef<() => void>(()=>{})
  const capture=useRef<ReturnType<typeof recorder> | null>(null)
  const clock=useRef<(() => number|null) | null>(null)
  const [message,setMessage]=useState('')
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([])
  const [selected,setSelected]=useState('')
  const [ready,setReady]=useState(false)
  const [remaining,setRemaining]=useState(15)
  const [quality,setQuality]=useState('No signal')
  const [boxes,setBoxes]=useState<number[][]>([])
  const [active,setActive]=useState(false)
  // performance.now() at which the calibration clock started.
  const origin=useRef(0)
  const stop=useCallback(()=>{
    const elapsed=clock.current?.()
    if(elapsed!=null)recording.current?.finish(elapsed)
    cleanup.current()
    recording.current=null
    remote.current=null
    capture.current=null
    clock.current=null
  },[])
  useEffect(()=>()=>stop(),[stop])

  async function open(id='') {
    stop()
    setActive(false)
    setRemaining(15)
    setProgress(0)
    setPolys([])
    setQuality('No signal')
    setReady(false)
    setBoxes([])
    setMessage('Waiting for camera and local face model…')
    let closed=false, callback=0, watchdog=0, unlock=()=>{}
    const element=video.current!
    let stream: MediaStream|undefined
    let face: {close:()=>void}|undefined
    cleanup.current=()=>{
      if (closed) return
      closed=true
      v2.current?.stop()
      v2.current=null
      window.clearInterval(watchdog)
      unlock()
      if (callback) element.cancelVideoFrameCallback(callback)
      stream?.getTracks().forEach(track=>track.stop())
      attachCameraStream(element,null)
      face?.close()
    }
    function fail() {
      if (closed) return
      capture.current?.gap('Camera lost')
      recording.current?.gap(clock.current?.()??0)
      cleanup.current()
      setActive(false)
      setReady(false)
      setBoxes([])
      setMessage('Camera unavailable. Check permission, lighting and browser support, retry or continue without video.')
    }
    try {
      const media=await navigator.mediaDevices.getUserMedia({
        // More pixels per skin patch lowers sensor noise in the colour averages.
        audio:false, video:{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:preferences().fps},
          ...(id?{deviceId:{exact:id}}:{facingMode:'user'})},
      })
      if (closed) { media.getTracks().forEach(t=>t.stop()); return }
      stream=media
      const track=media.getVideoTracks()[0]
      track.onended=fail
      attachCameraStream(element,media)
      await element.play()
      const devices=await navigator.mediaDevices.enumerateDevices()
      if (closed) return
      setDevices(devices.filter(d=>d.kind==='videoinput'))
      setSelected(track.getSettings().deviceId ?? '')
      const {Tracker,detector}=await import('./face')
      if (closed) return
      const model=await detector()
      if (closed) { model.close(); return }
      face=model
      const tracker=new Tracker()
      const calibration=new RegionalPulse()
      let lastUpdate=performance.now(),lastFrame=lastUpdate, count=0
      if(!legacy){
        const {pipeline}=await import('./v2/pipeline')
        if(closed)return
        lastUpdate=lastFrame=performance.now()
        const base=lastUpdate
        origin.current=base
        v2.current=pipeline(files,()=>clock.current?(clock.current()??NaN)/1000:(performance.now()-base)/1000,
          (r,now)=>remote.current?remote.current(r):recording.current?.write(r,now*1000),fail)
      }
      const deadline=lastUpdate+15000
      // Fix exposure, white balance and focus once they settle. The small step
      // this causes is discarded with the calibration buffer.
      unlock=lockWhenSettled(track,2500,()=>{
        if(closed || clock.current)return
        v2.current?.clear()
        calibration.reset('Camera settings fixed')
      })
      setActive(true)
      watchdog=window.setInterval(()=>{
        if (closed || clock.current?.()===null) return
        const now=performance.now()
        if(!clock.current)setRemaining(Math.max(0,Math.ceil((deadline-now)/1000)))
        if(now-lastFrame<600)return
        calibration.reset('Waiting for frames')
        v2.current?.clear()
        setProgress(0)
        setQuality('No signal')
        setReady(false)
        setMessage('No recent frames. Retry camera access.')
      },500)
      function frame(_:number,meta:VideoFrameCallbackMetadata) {
        if (closed) return
        try {
          const t=performance.now()
          lastFrame=t
          const elapsed=clock.current?.()
          if(elapsed!==null && v2.current){
            const stamp=meta.captureTime??meta.presentationTime??t
            const ms=(elapsed??(t-deadline+15000))-Math.max(0,t-stamp)
            const result=v2.current.read(element,model,ms/1000)
            if(result && t-lastUpdate>250){
              if(elapsed===undefined){
                setPolys(result.polys)
                setProgress(result.progress())
                setReady(result.ready)
                setQuality(result.quality)
              }
              setMessage(result.message)
              lastUpdate=t
            }
          }else if (elapsed!==null && legacy) {
            const sample=tracker.read(element,model,t)
            if (elapsed!==undefined) capture.current?.read(elapsed,sample)
            else {
              if (typeof sample==='string') calibration.interrupt(t,sample)
              else calibration.push(t,sample)
              const pulse=calibration.selected
              if(pulse.bpm===null)setReady(false)
              count++
              if (t-lastUpdate>400) {
                const fps=Math.round(1000*count/(t-lastUpdate))
                setReady(pulse.bpm!==null && fps>=10)
                setQuality(fps<10?'No signal':grade(pulse.bpm,pulse.concentration))
                setBoxes([...tracker.boxes])
                setMessage((fps<10?'Low frame rate · Close video apps · ':'')+pulse.message+' · '+fps+' fps')
                lastUpdate=t
                count=0
              }
            }
          }
          callback=element.requestVideoFrameCallback(frame)
        } catch { fail() }
      }
      callback=element.requestVideoFrameCallback(frame)
      return true
    } catch { fail();return false }
  }
  function start(run:ReturnType<typeof begin>, elapsed:()=>number|null) {
    clock.current=elapsed
    if(v2.current){
      // Keep the calibration frames: move them onto the session clock so the
      // first seconds already have a full analysis window.
      rebase(elapsed)
      recording.current=v2Recorder(run,v2.current.names)
      setPolys([])
      setMessage('Collecting a fresh pulse window')
    }else if(legacy)capture.current=recorder(run)
  }
  function rebase(elapsed:()=>number|null){
    const now=elapsed()
    v2.current?.rebase(now==null?NaN:(now-(performance.now()-origin.current))/1000)
  }
  function transmit(elapsed:()=>number|null,send:(r:Reading)=>void){
    clock.current=elapsed
    remote.current=send
    rebase(elapsed)
    setPolys([])
  }
  function pause(enabled:boolean) {
    if (!capture.current&&!recording.current&&!remote.current) return
    v2.current?.clear()
    if(!enabled)recording.current?.gap(clock.current?.()??0)
    capture.current?.gap('Interrupted')
    const stream=video.current?.srcObject as MediaStream|null
    stream?.getVideoTracks().forEach(track=>{track.enabled=!enabled})
  }
  return {open,stop,start,transmit,pause,active,ready,remaining,quality,message,devices,selected,boxes,files,setFiles,polys,progress,
    tick:(t:number)=>{capture.current?.tick(t);recording.current?.tick(t)}}
}
