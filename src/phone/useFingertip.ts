import {useCallback,useEffect,useRef,useState,type RefObject} from 'react'
import {attachCameraStream} from '../webcam/useCamera'
import {FingertipPulse,type Color} from './fingertip'
import type {Observation} from '../webcam/v2/record'

const initial = {active:false,ready:false,quality:'No signal',remaining:15,message:''}
type TorchCapabilities = MediaTrackCapabilities & {torch?:boolean|boolean[]}
type TorchSettings = MediaTrackSettings & {torch?:boolean}

export function useFingertip(video:RefObject<HTMLVideoElement|null>) {
  const [state,setState] = useState(initial)
  const clock = useRef<(()=>number|null)|null>(null)
  const transmitTo = useRef<((r:Observation)=>void)|null>(null)
  const cleanup = useRef(()=>{})
  const suspend = useRef<((paused:boolean)=>void)|null>(null)
  const engine = useRef(new FingertipPulse())
  const stop = useCallback(()=>{
    cleanup.current()
    clock.current=null
    transmitTo.current=null
    suspend.current=null
    engine.current.clear()
  },[])
  useEffect(()=>()=>stop(),[stop])

  async function open() {
    stop()
    setState({...initial,message:'Opening rear camera and flashlight…'})
    const element=video.current!
    let stream:MediaStream|undefined, closed=false, frame=0, timer=0, paused=false
    cleanup.current=()=>{
      closed=true
      clearInterval(timer)
      if(frame) element.cancelVideoFrameCallback(frame)
      stream?.getTracks().forEach(track=>track.stop())
      if(stream && element.srcObject===stream) attachCameraStream(element,null)
    }
    function fail(message:string) {
      if(closed)return
      stop()
      setState({...initial,message})
    }
    try {
      const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{
        facingMode:{exact:'environment'},width:{ideal:320},height:{ideal:240},frameRate:{ideal:30}}})
      if(closed){media.getTracks().forEach(t=>t.stop());return false}
      stream=media
      const track=stream.getVideoTracks()[0]
      const unsupported='Rear flashlight unavailable on this camera or browser. Choose Face camera to continue.'
      const capability=(track.getCapabilities?.() as TorchCapabilities|undefined)?.torch
      if(!(Array.isArray(capability)?capability.includes(true):capability)){fail(unsupported);return false}
      const torch=async (on:boolean)=>{
        await track.applyConstraints({advanced:[{torch:on} as MediaTrackConstraintSet]})
        const actual=(track.getSettings() as TorchSettings).torch
        if(actual!==undefined && actual!==on)throw Error('Flashlight setting rejected')
      }
      track.onended=()=>fail('Rear camera disconnected. Choose a camera and try again.')
      attachCameraStream(element,stream)
      await element.play()
      if(closed)return false
      try{await torch(true)}catch{fail(unsupported);return false}
      if(closed)return false
      // Pool a central area of the covered lens. Frames never leave the phone.
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=16
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      if(!ctx)throw Error('Canvas unavailable')
      const start=performance.now()
      let last=start, changing=Promise.resolve(), adjusting=false, revision=0
      suspend.current=enabled=>{
        paused=enabled
        engine.current.clear()
        track.enabled=!enabled
        adjusting=true
        const request=++revision
        changing=changing.then(async()=>{
          if(closed || request!==revision)return
          await torch(!enabled)
          if(request===revision)adjusting=false
        }).catch(()=>fail('Flashlight control was lost. Fingertip capture stopped.'))
      }
      function sample(now:number,meta:VideoFrameCallbackMetadata) {
        if(closed)return
        try {
          last=now
          const elapsed=clock.current?clock.current():now-start
          if(!paused && !adjusting && elapsed!=null && element.videoWidth){
            const w=element.videoWidth,h=element.videoHeight
            ctx!.drawImage(element,w/4,h/4,w/2,h/2,0,0,16,16)
            const pixels=ctx!.getImageData(0,0,16,16).data
            const rgb:Color=[0,0,0]
            for(let i=0;i<pixels.length;i+=4){
              rgb[0]+=pixels[i]/256
              rgb[1]+=pixels[i+1]/256
              rgb[2]+=pixels[i+2]/256
            }
            const stamp=meta.captureTime??meta.presentationTime??now
            const reading=engine.current.read((elapsed-Math.max(0,now-stamp))/1000,rgb)
            if(reading)transmitTo.current?.(reading)
          }
          frame=element.requestVideoFrameCallback(sample)
        }catch{fail('Rear camera frames unavailable. Try Face camera.')}
      }
      frame=element.requestVideoFrameCallback(sample)
      function status(){
        if(closed || paused)return
        const now=performance.now()
        const stalled=now-last>700
        if(stalled)engine.current.clear()
        const ready=engine.current.ready
        setState({active:true,ready,remaining:Math.max(0,Math.ceil(15-(now-start)/1000)),
          quality:ready?'Pulse detected':'No signal',
          message:stalled?'Waiting for rear camera frames':engine.current.message})
      }
      status()
      timer=window.setInterval(status,350)
      return true
    } catch {
      fail('Cannot open the rear camera. Check camera permission or choose Face camera.')
      return false
    }
  }
  function transmit(elapsed:()=>number|null,send:(r:Observation)=>void){
    engine.current.clear()
    clock.current=elapsed
    transmitTo.current=send
  }
  return {...state,open,stop,transmit,pause:(enabled:boolean)=>suspend.current?.(enabled)}
}
