// Run against a local dev server with npm run check:lab -- http://localhost:5173
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const server = process.argv[2] ? null : await createServer({server:{port:5197}})
await server?.listen()
const browser = await chromium.launch({channel:process.env.LAB_BROWSER || 'chrome',
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.clock.install()
  // Chrome supplies native media timestamps even when Playwright jumps the page clock.
  await page.addInitScript(()=>{
    const request=HTMLVideoElement.prototype.requestVideoFrameCallback
    HTMLVideoElement.prototype.requestVideoFrameCallback=function(callback){
      return request.call(this,(_,meta)=>callback(performance.now(),{...meta,captureTime:performance.now()}))
    }
  })
  await page.goto(process.argv[2] || server.resolvedUrls.local[0])
  const click = name => page.getByRole('button',{name,exact:true}).click()
  const heading = name => expect(page.getByRole('heading',{name,exact:true})).toBeVisible()
  async function prepare(practice, synthetic=false) {
    await page.getByRole('checkbox',{name:/voluntarily/}).check()
    await click('Continue to setup')
    await page.getByLabel(/Check your input/).fill('42')
    for (const box of await page.getByRole('dialog').getByRole('checkbox').all()) await box.check()
    await click('Practice arithmetic')
    if (!practice) {
      await click('Skip practice and start')
      if (synthetic) {
        await click('I agree · Enable camera')
        await page.getByRole('button',{name:'Start with webcam'}).click({timeout:35000})
        return
      }
      if (!checkedCamera) {
        checkedCamera=true
        await click('I agree · Enable camera')
        await expect(page.getByText(/fps/)).toBeVisible({timeout:20000})
        const start=page.getByRole('button',{name:'Start with webcam'})
        await expect(start).toBeDisabled()
        await page.clock.fastForward(16000)
        await expect(page.getByText(/Heart rate may be missing/)).toBeVisible()
        await click('Retry calibration')
        await expect(page.getByText(/fps/)).toBeVisible({timeout:20000})
        await expect(start).toBeDisabled()
        await page.clock.fastForward(16000)
        return start.click()
      }
      return click('Continue without camera')
    }
    for (let i=0;i<2;i++) {
      await page.getByLabel('Practice answer').fill('12')
      await click('Check answer')
    }
    await click('Start experiment')
  }
  async function advance(seconds) {
    await page.clock.fastForward(seconds*1000+100)
  }
  async function complete(demo, reverse, synthetic=false) {
    await prepare(demo,synthetic)
    await heading('Resting baseline')
    await click('Pause')
    await advance(10)
    await click('Resume session')
    if (synthetic) await page.waitForTimeout(20500)
    await advance(demo ? 15 : 120)
    for (let i=0;i<2;i++) {
      await click('2')
      await heading('Mental arithmetic')
      await page.getByLabel('Answer',{exact:true}).fill('0')
      await click('Submit')
      await advance(demo ? 20 : 90)
      await click('8')
      await heading(Boolean(i) === reverse ? 'Passive rest' : 'Guided breathing')
      await advance(demo ? 25 : 120)
      await click('3')
      if (!i) {
        await heading('Washout')
        await advance(demo ? 15 : 90)
      }
    }
    await heading('Debriefing')
    await expect(page.getByText(/Mean response time/)).toBeVisible()
    await expect(page.getByRole('cell',{name:'8',exact:true})).toHaveCount(2)
    if (demo) await click('Finish demo')
    else {
      await click('Save session on this device')
      await click('Saved · Return to lab')
    }
  }
  let checkedCamera=false
  await click('Virtual Lab')
  await click('Try demo · 2–3 min')
  await click('Full screen')
  await click('Exit full screen')
  await click('Continue to setup')
  await heading('Welcome and consent')
  await complete(true,false)
  await page.getByPlaceholder('Name this experiment').fill('Lab verification')
  for (const code of ['P01','P02']) {
    await page.getByLabel(/Anonymous participant/).fill(code)
    await click('Save draft')
    await click('Run session')
    await complete(false,code === 'P02')
  }
  await click('Run session')
  await prepare(false)
  await click('Stop and discard')
  await click('Withdraw and discard')
  await page.reload()
  await click('Lab verification')
  const participants = page.getByRole('combobox',{name:'Participant'})
  await expect(participants.locator('option')).toHaveCount(2)
  for (const code of ['P01','P02']) {
    await participants.selectOption({label:code})
    await expect(page.getByRole('combobox',{name:'Session'}).locator('option')).toHaveCount(1)
    await heading('Session results')
    await expect(page.getByRole('cell',{name:code==='P01'?'1. Passive rest':'1. Guided breathing'})).toBeVisible()
    await expect(page.getByText(/Mean response time/)).toBeVisible()
    await click('Recovery Analysis')
    await heading('Session results')
    await click('Overview')
  }
  // Test-only color source in a disposable browser profile. Exercise recording and reload.
  await page.route('**/src/webcam/face.ts*', route=>route.fulfill({
    contentType:'application/javascript',
    body:`export function detector(){return {close(){}}}
      export class Tracker {
        boxes=[]
        read(video,model,t) {
          const v=Math.sin(t*72*Math.PI/30000)
          return {zones:[null,[150+v*.2,100+v,75+v*.1],null]}
        }
      }`,
  }))
  await page.reload()
  await click('Lab verification')
  await click('Virtual Lab')
  await page.getByLabel('Webcam engine').selectOption('legacy')
  await page.getByLabel(/Anonymous participant/).fill('TEST')
  await click('Save draft')
  await click('Run session')
  await complete(false,false,true)
  await page.reload()
  await click('Lab verification')
  await participants.selectOption({label:'TEST'})
  await heading('Webcam estimates · Experimental')
  console.log(await page.getByText(/usable seconds/).innerText())
  await expect(page.getByText(/^[1-9]\d* of \d+ usable seconds/)).toBeVisible()
  await page.getByText('Compare with a synchronized reference').click()
  await page.getByLabel('Reference CSV').setInputFiles({name:'reference.csv',mimeType:'text/csv',
    buffer: Buffer.from(['timestampMs,bpm',...Array.from({length:20},(_,i)=>(i+1)*1000+',72')].join('\n'))})
  await expect(page.getByText(/MAE .*RMSE/)).toBeVisible()
  await click('Recovery Analysis')
  await heading('Webcam estimates · Experimental')
  assert.deepEqual(errors,[])
  console.log('Passed demo, practice, interruption, withdrawal, counterbalancing, storage and Dashboard reload.')
} finally {
  await browser.close()
  await server?.close()
}
