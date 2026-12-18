import { FaceLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import type {RGB,Regions} from './pulse'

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
  moving:boolean[]=[]
  guidance = ''

  constructor() {
    this.canvas.width=320
    this.canvas.height=240
  }
  read(video: HTMLVideoElement, face: FaceLandmarker, t: number): Regions | string {
    const ctx = this.ctx
    ctx.drawImage(video,0,0,320,240)
    if (t-this.checked >= 130) {
      this.checked=t
      const faces = face.detectForVideo(this.canvas,t).faceLandmarks
      const last = this.boxes
      this.boxes=[]
      this.moving=[]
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
      this.moving=boxes.map(([x,y],i)=>!!last.length && Math.hypot(x-last[i][0],y-last[i][1])>width*.045)
      this.boxes=boxes.map((box,i)=>!last.length||this.moving[i] ? box :
        box.map((v,j)=>Math.round(.6*last[i][j]+.4*v)) as Box)
    }
    if (!this.boxes.length) return this.guidance
    if (this.moving.every(Boolean)) return 'Hold your head still'
    const zones=this.boxes.map((box,index):RGB|null=>{
      if(this.moving[index])return null
      const rgb:RGB=[0,0,0]
      let count=0
      const {data} = ctx.getImageData(...box)
      const pixels=data.length/4
      for (let i=0;i<data.length;i+=4) {
        if (data[i+1]<20 || Math.max(data[i],data[i+1],data[i+2])>=250) continue
        for (let j=0;j<3;j++) rgb[j]+=data[i+j]
        count++
      }
      if(count<pixels*.65)return null
      return [rgb[0]/count,rgb[1]/count,rgb[2]/count]
    })
    if(zones.some(Boolean))return {zones}
    const [x,y,w,h]=this.boxes[0]
    const green=ctx.getImageData(x+Math.floor(w/2),y+Math.floor(h/2),1,1).data[1]
    return green<50 ? 'Face a soft light and avoid bright windows behind you' : 'Reduce glare and use even lighting'
  }
}
