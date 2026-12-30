import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
import {readFile} from 'node:fs/promises'
import {PeerServer} from 'peer'
import jsQR from 'jsqr'
import {PNG} from 'pngjs'
const fingertip=!!process.env.FINGERTIP
const testSync=!!process.env.TEST_SYNC
const cameraLoss=!!process.env.TEST_CAMERA_LOSS
let signal
if(!process.env.PUBLIC_SIGNAL){
  process.env.VITE_PEER_HOST='127.0.0.1'
  process.env.VITE_PEER_PORT='5199'
  await new Promise(resolve=>PeerServer({host:'127.0.0.1',port:5199},s=>{signal=s;resolve()}))
}
const server=await createServer({server:{host:'127.0.0.1',port:5196}})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
const diagnostics=[]
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  phone.setDefaultTimeout(15000)
  phone.on('pageerror',e=>errors.push(e.message))
  for(const p of [phone,page]){
    diagnostics.push(async()=>console.log('Session status:',await p.getByRole('status').allTextContents(), 'alerts:',await p.getByRole('alert').allTextContents()))
    p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))})
    await p.addInitScript(()=>{
      const open=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      window.opens=0
      navigator.mediaDevices.getUserMedia=async opts=>{
        window.opens++
        window.stream=await open(opts)
        return window.stream
      }
    })
  }
  if(fingertip)await phone.addInitScript(()=>{
    // Deliver the synthetic optical signal on its own 30 Hz clock. A headless
    // video compositor may skip renders even while the synthetic track is live.
    const requestFrame=HTMLVideoElement.prototype.requestVideoFrameCallback
    const cancelFrame=HTMLVideoElement.prototype.cancelVideoFrameCallback
    let cursor=0
    HTMLVideoElement.prototype.requestVideoFrameCallback=function(callback){
      if(!window.requestedRear)return requestFrame.call(this,callback)
      const now=performance.now()
      if(now-cursor>1000)cursor=now
      cursor+=1000/30
      const captureTime=cursor
      return setTimeout(()=>{
        window.syntheticCapture=captureTime
        callback(performance.now(),{captureTime})
      },Math.max(0,captureTime-now))
    }
    HTMLVideoElement.prototype.cancelVideoFrameCallback=function(id){
      if(window.requestedRear)clearTimeout(id)
      else cancelFrame.call(this,id)
    }
    const request=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia=async options=>{
      if(options.video?.facingMode?.exact!=='environment')return request(options)
      window.requestedRear=true
      const stream=await request({video:true,audio:false})
      const track=stream.getVideoTracks()[0]
      const settings=track.getSettings.bind(track)
      window.light=false
      track.getCapabilities=()=>({torch:!window.noTorch})
      track.applyConstraints=async constraints=>{window.light=constraints.advanced[0].torch}
      track.getSettings=()=>({...settings(),facingMode:'environment',torch:window.light})
      return stream
    }
    const draw=CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage=function(...args){
      if(this.canvas.width!==16||this.canvas.height!==16)return draw.apply(this,args)
      const pulse=Math.sin(2*Math.PI*1.2*window.syntheticCapture/1000)
      this.fillStyle=window.light?'rgb(255,'+Math.round(76+2*pulse)+',45)':'black'
      this.fillRect(0,0,16,16)
    }
  })
  await phone.route('**/v2/engine/tracking.ts*',route=>route.fulfill({
    contentType:'application/javascript',
    body:`export class Tracker {
      sample(video,model,t){
        const p=Math.sin(2*Math.PI*1.2*t)
        const z=[0,1,2].map(k=>[151+k+.38*p,103+p,84+.15*p])
        return {overlay:{points:[],polys:[]},frame:{t,z,tiles:z.map(rgb=>Array(6).fill(rgb)),x:.5,y:.5,motion:0,light:122,reason:''}}
      }
    }`
  }))
  await page.goto(server.resolvedUrls.local[0])
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).first().click()
  await click('Virtual Lab')
  await page.getByPlaceholder('Name this experiment').fill('V2 verification')
  await expect(page.getByLabel('Webcam engine')).toHaveValue('v2')
  for(let i=15;i>=4;i--)await click(new RegExp('^Delete phase '+i+' ·'))
  await click(/^Edit phase 3 /)
  await page.getByLabel('Duration in seconds').fill(cameraLoss?'85':testSync?'40':'21')
  await click('Apply changes')
  await click('Save draft')
  await click('Run session')
  await page.getByRole('checkbox',{name:/voluntarily/}).check()
  await click('Continue to setup')
  for(const box of await page.getByRole('dialog').getByRole('checkbox').all())await box.check()
  await click('Continue to camera setup')
  await click('Use phone camera')
  const image=page.getByAltText('Scan to pair phone camera')
  await image.waitFor({timeout:20000})
  const png=PNG.sync.read(Buffer.from((await image.getAttribute('src')).split(',')[1],'base64'))
  const url=jsQR(new Uint8ClampedArray(png.data),png.width,png.height).data
  expect(new URL(url).origin).toBe(new URL(page.url()).origin)
  await phone.goto(url)
  const tap=name=>phone.getByRole('button',{name,exact:true}).tap()
  if(fingertip){
    await phone.getByLabel('Measurement mode').selectOption('fingertip')
    await phone.evaluate(()=>{window.noTorch=true})
    await tap('Allow camera and pair')
    await expect(phone.getByRole('status')).toContainText('flashlight unavailable')
    expect(await phone.evaluate(()=>window.stream.getVideoTracks()[0].readyState)).toBe('ended')
    await phone.evaluate(()=>{window.noTorch=false;window.opens=0})
  }
  if(process.env.CAMERA_FIRST){
    expect(await phone.evaluate(()=>window.opens)).toBe(0)
    await tap('Allow camera and pair')
    await phone.getByText(/Paired · calibrating/).waitFor({timeout:25000})
    expect(await phone.evaluate(()=>window.opens)).toBe(1)
  }else{
    await tap('Pair with laptop')
    await phone.getByText(/Paired · set up/).waitFor()
    expect(await phone.evaluate(()=>window.opens)).toBe(0)
    await tap('I agree · Enable phone camera')
  }
  expect(phone.url()).not.toContain('#phone=')
  await expect(image).toBeHidden()
  if(fingertip){
    await phone.getByText(/Paired · calibrating/).waitFor()
    await phone.evaluate(()=>{window.light=false})
    await expect(page.getByText(/Flashlight off/)).toBeVisible({timeout:10000})
    await expect(page.getByRole('button',{name:'Start with phone'})).toBeDisabled()
    await tap('Retry flashlight')
  }
  await expect(phone.getByText(/Signal detected/)).toBeVisible({timeout:35000})
  if(fingertip)expect(await phone.evaluate(()=>window.requestedRear&&window.light)).toBe(true)
  await click('Start with phone')
  await phone.getByText(/Recording · follow/).waitFor()
  await click('Pause')
  await phone.getByText('Paused by laptop').waitFor()
  expect(await phone.evaluate(()=>window.stream.getVideoTracks()[0].enabled)).toBe(false)
  if(fingertip)expect(await phone.evaluate(()=>window.light)).toBe(false)
  await click('Resume session')
  await phone.getByText(/Recording · follow/).waitFor()
  expect(await page.evaluate(()=>window.opens)).toBe(0)
  if(testSync){
    // Delay traffic while preserving packet order and an active WebRTC link.
    await phone.evaluate(()=>{
      const send=RTCDataChannel.prototype.send
      const until=performance.now()+10500
      let queue=Promise.resolve()
      RTCDataChannel.prototype.send=function(data){
        const delay=performance.now()<until?300:0
        const ready=new Promise(resolve=>setTimeout(resolve,delay))
        queue=queue.then(()=>ready).then(()=>send.call(this,data))
      }
    })
    await expect(page.getByText(/measurements are on hold/)).toBeVisible({timeout:14000})
    await expect(page.getByText(/measurements are on hold/)).toBeHidden({timeout:10000})
    await expect(phone.getByText(/Recording · follow/)).toBeVisible()
  }
  if(process.env.TEST_LOSS || cameraLoss){
    if(cameraLoss){
      await expect(page.getByText(/Phase 1 of 1 · 23s remaining/)).toBeVisible({timeout:75000})
      await phone.evaluate(()=>window.stream.getVideoTracks()[0].dispatchEvent(new Event('ended')))
      await expect(phone.getByRole('alert')).toContainText('Rear camera disconnected')
    }else await tap('Disconnect phone')
    await expect(page.getByText(/Phone disconnected/)).toBeVisible()
    await click('Stop and discard')
    await click('Withdraw and discard')
    expect(await phone.evaluate(()=>window.stream.getVideoTracks()[0].readyState)).toBe('ended')
    console.log('Disconnect and withdrawal passed')
  }else{
    await expect(page.getByText('Session complete')).toBeVisible({timeout:testSync?45000:30000})
    await phone.getByText(/Connection ended/).waitFor()
    expect(await phone.evaluate(()=>window.stream.getVideoTracks()[0].readyState)).toBe('ended')
    await click('Save session on this device')
    await click('Saved · Return to lab')
    await page.reload()
    await click('V2 verification')
    await expect(page.getByText(fingertip?/Phone fingertip · [1-9].*usable HR updates/:/PulseLab V2 · [1-9].*usable HR updates/)).toBeVisible()
    const file=page.waitForEvent('download')
    await click('Download estimates and quality CSV')
    const csv=await file
    if(fingertip)expect(csv.suggestedFilename()).toBe('fingertip-estimates.csv')
    const rows=(await readFile(await csv.path(),'utf8')).trim().split(/\r?\n/).slice(1).map(l=>l.split(','))
    expect(rows.length).toBeGreaterThanOrEqual(20)
    const usable=rows.filter(r=>r[1])
    expect(usable.length).toBeGreaterThan(2)
    if(testSync)expect(usable.every(r=>+r[0]>=20000)).toBe(true)
    expect(usable.every(r=>+r[0]>=10000&&Math.abs(+r[1]-72)<3&&+r[2]>=55)).toBe(true)
    expect(errors).toEqual([])
    console.log('Phone QR, consent, WebRTC, calibration, pause, session, reload, CSV passed',usable.length,'accepted of',rows.length)
  }
  if(!process.env.PUBLIC_SIGNAL){
    await phone.goto('about:blank')
    await phone.goto(url)
    await tap('Allow camera and pair')
    await expect(phone.getByRole('alert')).toContainText('no longer waiting',{timeout:20000})
    expect(await phone.evaluate(()=>window.stream.getVideoTracks()[0].readyState)).toBe('ended')
    console.log('Used QR rejected and phone camera released')
  }
}catch(error){
  process.exitCode=1
  for(const report of diagnostics)await report()
  throw error
}finally{
  await browser.close()
  await server.close()
  signal?.close()
  // PeerServer schedules recurring cleanup timers even after its HTTP server closes.
  if(signal)setTimeout(()=>process.exit(process.exitCode??0),100)
}
