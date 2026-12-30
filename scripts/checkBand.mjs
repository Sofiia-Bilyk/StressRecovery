import {chromium,expect} from '@playwright/test'
import {createServer} from 'vite'
const server=await createServer({server:{port:5197,strictPort:true}})
await server.listen()
const browser=await chromium.launch({channel:process.env.LAB_BROWSER||'chrome'})
try{
  const page=await browser.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>console.error(e))
  await page.clock.install()
  await page.goto(server.resolvedUrls.local[0])
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('Virtual Lab')
  await page.getByPlaceholder('Name this experiment').fill('Band verification')
  await page.getByLabel(/Muscle activity/).check()
  await page.getByLabel('Estimated heart rate').uncheck()
  await click('Save draft')
  await click('Run session')
  await page.getByRole('checkbox',{name:/voluntarily/}).check()
  await click('Continue to setup')
  await page.getByLabel(/Check your input/).fill('42')
  for(const box of await page.getByRole('dialog').getByRole('checkbox').all()) await box.check()
  await click('Practice arithmetic')
  await click('Skip practice and start')
  await click('Preview simulated signals')
  await expect(page.getByText(/Synthetic preview only/)).toBeVisible({timeout:20000})
  await expect(page.getByText('Continue with Neural Band')).toHaveCount(0)
  const stopped=page.waitForResponse(r=>r.url().endsWith('/stop') && r.status()===200)
  await click('Disconnect Neural Band')
  await stopped
  console.log('Real background preview and stop passed')
  await page.route('**/__band/launch',r=>r.fulfill({status:204}))
  let stoppedLive=false
  await page.route('http://127.0.0.1:4789/stop',r=>{stoppedLive=true;return r.fulfill({json:{}})})
  let demo=false,id=0
  await page.route('http://127.0.0.1:4789/{connect,emg}',async route=>{
    const now=performance.now()
    await route.fulfill({json:{now,stream:demo?'test':'test2',demo,windows:[
      {id:++id,start:now-126,end:now-1,channels:[12,20,30,40,50,60,70,80]},
    ]}})
  })
  await click('I agree · Connect Neural Band')
  await click('Continue with Neural Band')
  await page.waitForTimeout(800)
  await click('Pause')
  await click('Resume session')
  const advance=seconds=>page.clock.fastForward(seconds*1000+100)
  await advance(120)
  for(let i=0;i<2;i++){
    await click('2')
    await advance(90)
    await click('8')
    await advance(120)
    await click('3')
    if(!i)await advance(90)
  }
  await expect(page.getByText(/complete windows of/)).toBeVisible()
  await expect.poll(()=>stoppedLive).toBe(true)
  await click('Save session on this device')
  await click('Saved · Return to lab')
  await page.reload()
  await click('Band verification')
  const download=page.waitForEvent('download')
  await click('Download muscle activity CSV')
  const file=await download
  const csv=await (await file.createReadStream()).toArray()
  expect(Buffer.concat(csv).toString()).toContain('45.25,12,20,30,40,50,60,70,80')
  await click('Recovery Analysis')
  await expect(page.getByText(/complete windows of/)).toBeVisible()
  console.log('Band preview, session, save, reload, CSV and recovery view passed')
}finally{
  await browser.close()
  await server.close()
}
