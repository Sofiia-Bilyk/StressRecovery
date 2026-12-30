import {useCallback,useEffect,useRef,useState,type RefObject} from 'react'
import {attachCameraStream} from '../webcam/useCamera'
import {FingertipPulse,lensRegions} from './fingertip'
import {lockWhenSettled} from '../webcam/cameraControl'
import type {Observation} from '../webcam/v2/record'

const initial = {active:false,ready:false,quality:'No signal',remaining:15,message:'',lightOff:false}
type TorchCapabilities = MediaTrackCapabilities & {torch?:boolean|boolean[]}
type TorchSettings = MediaTrackSettings & {torch?:boolean}

export function useFingertip(video:RefObject<HTMLVideoElement|null>) {
  const [state,setState] = useState(initial)
  const clock = useRef<(()=>number|null)|null>(null)
  const transmitTo = useRef<((r:Observation)=>void)|null>(null)
  const cleanup = useRef(()=>{})
  const suspend = useRef<((paused:boolean)=>void)|null>(null)
  const retryLight=useRef<(()=>void)|null>(null)
  const engine = useRef(new FingertipPulse())
  // performance.now() at which the calibration clock started.
  const origin = useRef(0)
  const stop = useCallback(()=>{
    cleanup.current()
    clock.current=null
    transmitTo.current=null
    suspend.current=null
    retryLight.current=null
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
      // Sample the center and surrounding regions. Frames stay on the phone.
      // A 64 px grid with high-quality scaling averages far more sensor pixels
      // than a 16 px nearest-neighbour thumbnail, which lowers noise.
      const size=64
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=size
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      if(!ctx)throw Error('Canvas unavailable')
      ctx.imageSmoothingEnabled=true
      ctx.imageSmoothingQuality='high'
      // With the torch on, fix exposure and white balance once they settle so
      // the camera stops chasing the pulse it is trying to measure.
      const unlock=lockWhenSettled(track,2000,()=>{if(!closed)engine.current.clear()})
      const release=cleanup.current
      cleanup.current=()=>{unlock();release()}
      const start=performance.now()
      origin.current=start
      let last=start, changing=Promise.resolve(), adjusting=false, revision=0
      let lightOff=false
      function changeLight(on:boolean){
        engine.current.clear()
        adjusting=true
        const request=++revision
        changing=changing.then(async()=>{
          if(closed || request!==revision)return
          await torch(on)
          if(request===revision){
            lightOff=false
            adjusting=false
          }
        }).catch(()=>fail('Flashlight control was lost. Fingertip capture stopped.'))
      }
      suspend.current=enabled=>{
        if(paused===enabled)return
        paused=enabled
        track.enabled=!enabled
        changeLight(!enabled)
      }
      retryLight.current=()=>{
        if(!closed && !adjusting && lightOff && !paused)changeLight(true)
      }
      function sample(now:number,meta:VideoFrameCallbackMetadata) {
        if(closed)return
        try {
          last=now
          const elapsed=clock.current?clock.current():now-start
          if(!paused && !adjusting && !lightOff && elapsed!=null && element.videoWidth){
            const w=element.videoWidth,h=element.videoHeight
            ctx!.drawImage(element,w/10,h/10,w*.8,h*.8,0,0,size,size)
            const pixels=ctx!.getImageData(0,0,size,size).data
            const stamp=meta.captureTime??meta.presentationTime??now
            const reading=engine.current.read((elapsed-Math.max(0,now-stamp))/1000,lensRegions(pixels,size))
            if(reading)transmitTo.current?.(reading)
          }
          frame=element.requestVideoFrameCallback(sample)
        }catch{fail('Rear camera frames unavailable. Try Face camera.')}
      }
      frame=element.requestVideoFrameCallback(sample)
      function status(){
        if(closed || paused || adjusting)return
        const now=performance.now()
        if((track.getSettings() as TorchSettings).torch===false){
          lightOff=true
          engine.current.clear()
          setState({...initial,active:true,lightOff:true,message:'Flashlight off · lift your finger and let the phone cool before retrying.'})
          return
        }
        if(lightOff)return
        const stalled=now-last>700
        if(stalled)engine.current.clear()
        const ready=engine.current.ready
        setState({active:true,lightOff,ready,remaining:Math.max(0,Math.ceil(15-(now-start)/1000)),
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
    // Keep the calibration window, moved onto the session clock.
    const now=elapsed()
    if(now==null)engine.current.clear()
    else engine.current.shift((now-(performance.now()-origin.current))/1000)
    clock.current=elapsed
    transmitTo.current=send
  }
  return {...state,open,stop,transmit,retryLight:()=>retryLight.current?.(),pause:(enabled:boolean)=>suspend.current?.(enabled)}
}
