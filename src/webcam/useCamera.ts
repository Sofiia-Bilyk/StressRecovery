import {useCallback, useEffect, useRef, useState, type RefObject} from 'react'
import type {begin} from '../lab/run'
import {RegionalPulse,grade} from './pulse'
import {recorder} from './record'
import {preferences} from '../research/preferences'

function attach(element: HTMLVideoElement, stream: MediaStream|null) {
  element.srcObject=stream
}

export function useCamera(video: RefObject<HTMLVideoElement|null>) {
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
  const stop=useCallback(()=>{
    cleanup.current()
    capture.current=null
    clock.current=null
  },[])
  useEffect(()=>()=>stop(),[stop])

  async function open(id='') {
    stop()
    setActive(false)
    setRemaining(15)
    setQuality('No signal')
    setReady(false)
    setBoxes([])
    setMessage('Waiting for camera and local face model…')
    let closed=false, callback=0, watchdog=0
    const element=video.current!
    let stream: MediaStream|undefined
    let face: {close:()=>void}|undefined
    cleanup.current=()=>{
      if (closed) return
      closed=true
      window.clearInterval(watchdog)
      if (callback) element.cancelVideoFrameCallback(callback)
      stream?.getTracks().forEach(track=>track.stop())
      attach(element,null)
      face?.close()
    }
    function fail() {
      if (closed) return
      capture.current?.gap('Camera lost')
      cleanup.current()
      setActive(false)
      setReady(false)
      setBoxes([])
      setMessage('Camera unavailable. Check permission, lighting and browser support, retry or continue without video.')
    }
    try {
      const media=await navigator.mediaDevices.getUserMedia({
        audio:false, video:{width:{ideal:640},height:{ideal:480},frameRate:{ideal:preferences().fps},
          ...(id?{deviceId:{exact:id}}:{facingMode:'user'})},
      })
      if (closed) { media.getTracks().forEach(t=>t.stop()); return }
      stream=media
      const track=media.getVideoTracks()[0]
      track.onended=fail
      attach(element,media)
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
      const deadline=lastUpdate+15000
      setActive(true)
      watchdog=window.setInterval(()=>{
        if (closed || clock.current) return
        const now=performance.now()
        setRemaining(Math.max(0,Math.ceil((deadline-now)/1000)))
        if(now-lastFrame<600)return
        calibration.reset('Waiting for frames')
        setQuality('No signal')
        setReady(false)
        setMessage('No recent frames. Retry camera access.')
      },500)
      function frame() {
        if (closed) return
        try {
          const t=performance.now()
          lastFrame=t
          const elapsed=clock.current?.()
          if (elapsed!==null) {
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
    } catch { fail() }
  }
  function start(run:ReturnType<typeof begin>, elapsed:()=>number|null) {
    clock.current=elapsed
    capture.current=recorder(run)
  }
  function pause(enabled:boolean) {
    if (!capture.current) return
    capture.current.gap('Interrupted')
    const stream=video.current?.srcObject as MediaStream|null
    stream?.getVideoTracks().forEach(track=>{track.enabled=!enabled})
  }
  return {open,stop,start,pause,active,ready,remaining,quality,message,devices,selected,boxes,
    tick:(t:number)=>capture.current?.tick(t)}
}
