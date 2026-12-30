import {chromium,expect} from '@playwright/test'
import {preview} from 'vite'
import assert from 'node:assert/strict'

const server=await preview({preview:{host:'127.0.0.1',port:4292}})
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const origin='https://baseline.test'
  const root=server.resolvedUrls.local[0]
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin||route.request().method()!=='GET'){
      errors.push('Unexpected request '+url.origin)
      return route.abort()
    }
    const response=await page.request.get(new URL(url.pathname,root).href)
    await route.fulfill({response})
  })
  await page.clock.install()
  page.setDefaultTimeout(12000)
  await page.goto(origin)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const show=name=>expect(page.getByText(name,{exact:true}).first()).toBeVisible({timeout:15000})
  await page.getByRole('button',{name:/Explore Example Study/}).click()
  await show('Recorded signals')
  await expect(page.getByRole('combobox',{name:'Participant'}).locator('option')).toHaveText('p01')
  await click('Recovery Analysis')
  await show('Cycle measurements')
  await click('Virtual Lab')
  await page.getByPlaceholder('Name this experiment').fill('Disposable study')
  await page.getByLabel(/Anonymous participant/).fill('PrivateCode')
  await click('Save draft')
  await click('Run session')
  await page.getByRole('checkbox',{name:/voluntarily/}).check()
  await click('Continue to setup')
  await page.getByLabel(/Check your input/).fill('42')
  for(const box of await page.getByRole('dialog').getByRole('checkbox').all())await box.check()
  await click('Practice arithmetic')
  await click('Skip practice and start')
  await click('Continue without camera')
  const advance=seconds=>page.clock.fastForward(1000*seconds+200)
  await advance(120)
  for(let i=0;i<2;i++){
    await click('2')
    await page.getByLabel('Answer',{exact:true}).fill('0')
    await click('Submit')
    await advance(90)
    await click('8')
    await advance(120)
    await click('3')
    if(!i)await advance(90)
  }
  await show('Session results')
  await click('Save session on this device')
  await click('Saved · Return to lab')
  await click('Study Library')
  await click('Disposable study')
  await show('Session results')
  const inspect=()=>page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('BaseLine')
      r.onsuccess=()=>resolve(r.result)
      r.onerror=()=>reject(r.error)
    })
    const counts={}
    for(const name of db.objectStoreNames){
      counts[name]=await new Promise(resolve=>{
        const r=db.transaction(name).objectStore(name).count()
        r.onsuccess=()=>resolve(r.result)
      })
    }
    db.close()
    return {counts,storage:JSON.stringify([localStorage,sessionStorage])}
  })
  for(let i=0;i<2;i++){
    const {counts,storage}=await inspect()
    assert.equal(counts.studies,2)
    assert.equal(counts.sessions,2)
    assert.ok(counts.signals>4)
    assert.doesNotMatch(storage,/Disposable study|PrivateCode/)
    if(!i)await page.reload()
    await show('Stress Resilience During Human-Computer Interaction')
    await expect(page.getByText('Disposable study',{exact:true})).toHaveCount(1)
  }
  await click('Disposable study')
  await show('Session results')
  await click('Study Library')
  await click('Stress Resilience During Human-Computer Interaction')
  await show('Recorded signals')
  assert.deepEqual(errors,[])
  console.log('Hosted build passed. Saved lab studies and sessions survive reload.')
}finally{
  await browser.close()
  await server.close()
}
