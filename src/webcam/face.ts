import { FaceLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import type {RGB} from './pulse'

export function detector() {
  return FaceLandmarker.createFromOptions({wasmLoaderPath, wasmBinaryPath}, {
    baseOptions:{modelAssetPath: import.meta.env.BASE_URL+'face_landmarker.task'},
    runningMode:'VIDEO', numFaces:2, minFaceDetectionConfidence:.6,
    minFacePresenceConfidence:.6, minTrackingConfidence:.6,
  })
}

type Box = [number,number,number,number]
export class Tracker {
  canvas = document.createElement('canvas')
  ctx = this.canvas.getContext('2d',{willReadFrequently:true})!
  boxes: Box[] = []
  checked = -Infinity
  warning = ''
  guidance = ''
  previousLight = 0
  constructor() {
    this.canvas.width=320
    this.canvas.height=240
  }
  read(video: HTMLVideoElement, face: FaceLandmarker, t: number): RGB | string {
    const ctx = this.ctx
    ctx.drawImage(video,0,0,320,240)
    if (t-this.checked >= 130) {
      this.checked=t
      const faces = face.detectForVideo(this.canvas,t).faceLandmarks
      const last = this.boxes
      this.boxes=[]
      this.warning=''
      if (faces.length !== 1) return this.guidance=faces.length ? 'Only one person should be visible' : 'Center your face in the frame'
      const f=faces[0]
      const width = Math.abs(f[454].x-f[234].x)*320
      if (width<75) return this.guidance='Move a little closer'
      if (Math.abs(f[1].x-(f[234].x+f[454].x)/2)*320 > width*.18) return this.guidance='Look straight ahead'
      // Forehead between the hairline and brow, plus the two upper cheeks.
      const boxes: Box[] = [[10,9],[50,101],[280,330]].map(([a,b],i) => {
        const w=Math.round(width*(i ? .16 : .32)), h=Math.round(width*.11)
        return [Math.round((f[a].x+f[b].x)*160-w/2),Math.round((f[a].y+f[b].y)*120-h/2),w,h]
      })
      if (boxes.some(([x,y,w,h])=>x<0 || y<0 || x+w>320 || y+h>240)) return this.guidance='Move back into view'
      if (last.length && boxes.some(([x,y],i)=>Math.hypot(x-last[i][0],y-last[i][1])>width*.045))
        this.warning='Hold your head still'
      // Dampen one-pixel landmark jitter without following a large movement slowly.
      this.boxes=!last.length||this.warning ? boxes : boxes.map((box,i)=>
        box.map((v,j)=>Math.round(.6*last[i][j]+.4*v)) as Box)
    }
    if (!this.boxes.length) return this.guidance
    if (this.warning) return this.warning
    const rgb: RGB = [0,0,0]
    let pixels=0, count=0
    for (const box of this.boxes) {
      const {data} = ctx.getImageData(...box)
      pixels+=data.length/4
      for (let i=0;i<data.length;i+=4) {
        if (data[i+1]<20 || Math.max(data[i],data[i+1],data[i+2])>=250) continue
        for (let j=0;j<3;j++) rgb[j]+=data[i+j]
        count++
      }
    }
    if (count < pixels*.8) return 'Use even light without shadows or glare'
    const light=rgb[1]/count
    const change=this.previousLight && Math.abs(light-this.previousLight)/this.previousLight
    this.previousLight=light
    if(change>.08)return 'Avoid sudden lighting changes'
    return [rgb[0]/count,light,rgb[2]/count]
  }
}
