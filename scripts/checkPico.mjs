import {chromium,expect} from '@playwright/test'
import {preview} from 'vite'
import {readFile} from 'node:fs/promises'
const server=await preview({preview:{host:'127.0.0.1',port:4297}})
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'serial',{value:{requestPort:async()=>{
      let rx,timer,t=0
      const send=s=>rx.enqueue(new TextEncoder().encode(s))
      return {
        open:async()=>{},
        readable:new ReadableStream({start(c){rx=c}}),
        writable:new WritableStream({write(chunk){
          const s=new TextDecoder().decode(chunk)
          if(s==='\r\x01')send('raw REPL; CTRL-B to exit\r\n>')
          if(s==='\x04')timer=setInterval(()=>{
            t+=50
            send('GSR,'+t+',')
            send((t%250?10000:30000)+'\r\n')
          },50)
          if(s.includes('\x03'))clearInterval(timer)
        }}),
        close:async()=>{clearInterval(timer);window.portClosed=true},
      }
    }}})
  })
  page.setDefaultTimeout(7000)
  await page.goto(server.resolvedUrls.local[0])
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).first().click()
  await click('Virtual Lab')
  await page.getByPlaceholder('Name this experiment').fill('Pico test')
  await page.getByLabel(/Skin conductance/).check()
  for(const i of [15,14,13,12,11,10,9,8,6,4])await click(new RegExp('^Delete phase '+i+' ·'))
  for(const i of [3,4,5]){
    await click(new RegExp('^Edit phase '+i+' ·'))
    await page.getByLabel('Duration in seconds').fill('3')
    await click('Apply changes')
  }
  await click('Save draft')
  await click('Run session')
  await page.getByRole('checkbox',{name:/voluntarily/}).check()
  await click('Continue to setup')
  await page.getByLabel(/Check your input/).fill('42')
  for(const box of await page.getByRole('dialog').getByRole('checkbox').all())await box.check()
  await click('Practice arithmetic')
  await click('Skip practice and start')
  await click('I agree · Connect Pico')
  await click('Continue with Pico')
  await click('Continue without camera')
  await click('Pause')
  await page.waitForTimeout(1000)
  await click('Resume session')
  await expect(page.getByText(/µS mean/)).toBeVisible({timeout:15000})
  await page.waitForFunction(()=>window.portClosed)
  const download=page.waitForEvent('download')
  await click('Download skin conductance CSV')
  const file=await readFile(await (await download).path(),'utf8')
  const rows=file.trim().split(/\r?\n/).slice(1).map(line=>line.split(','))
  expect(rows.length).toBeGreaterThan(140)
  expect(rows.length).toBeLessThan(195)
  expect(rows.some(r=>r[1]==='30000' && r[3]==='' && r[7]==='outside_range')).toBe(true)
  expect(rows.some(r=>r[1]==='10000' && Math.abs(+r[6])<1e-6 && +r[5]>0)).toBe(true)
  expect(rows.every((r,i)=>+r[0]>=0 && (!i || +r[0]>+rows[i-1][0]))).toBe(true)
  await click('Save session on this device')
  await click('Saved · Return to lab')
  await page.reload()
  await click('Pico test')
  await expect(page.getByText(/µS mean/)).toBeVisible()
  await click('Recovery Analysis')
  await expect(page.getByText('Cycle measurements')).toBeVisible()
  await click('Signal Analysis')
  await expect(page.getByText(/Skin conductance · µS/).first()).toBeVisible()
  console.log('Simulated Pico passed setup, pause, save, reopening and analysis')
}finally{
  await browser.close()
  await server.close()
}
