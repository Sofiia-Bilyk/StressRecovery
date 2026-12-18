import {chromium,expect} from '@playwright/test'
import {preview} from 'vite'
import assert from 'node:assert/strict'

const server=await preview({preview:{host:'127.0.0.1',port:4283}})
const browser=await chromium.launch({channel:'chrome'})
try{
  for(const touch of [false,true]){
    const page=await browser.newPage({hasTouch:touch,viewport:{width:touch?390:1400,height:900}})
    page.setDefaultTimeout(6000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(server.resolvedUrls.local[0])
    const icon=await page.locator('link[rel=icon]').getAttribute('href')
    const response=await page.request.get(new URL(icon,page.url()).href)
    assert.equal(response.headers()['content-type'].split(';')[0],'image/svg+xml')
    assert.match(await response.text(),/M2 24H8/)
    const button=name=>page.getByRole('button',{name,exact:typeof name==='string'}).first()
    const click=async name=>touch?button(name).tap():button(name).click()
    const editor=page.getByRole('dialog')
    await click('Virtual Lab')
    await click('Insert phase at position 2')
    await click(/^Washout 90s/)
    await expect(page.getByText(/16 phases .*16m 0s planned/)).toBeVisible()
    await click(/^Edit phase 2 · Washout/)
    await editor.getByLabel('Phase name').fill('Quiet break')
    await editor.getByLabel('Duration in seconds').fill('30')
    await editor.getByLabel('Participant instructions').fill('Rest quietly.')
    await click('Apply changes')
    await expect(page.getByText(/16 phases .*15m 0s planned/)).toBeVisible()
    await click(/^Delete phase 2 · Quiet break/)
    await expect(page.getByText(/15 phases .*14m 30s planned/)).toBeVisible()
    await click('Undo deletion')
    if(touch){
      await click(/^Edit phase 2 · Quiet break/)
      await editor.getByLabel('Duration in seconds').fill('45')
      await click('Move left')
    }else{
      await button(/^Edit phase 2 · Quiet break/).dragTo(button(/^Edit phase 1 ·/),{targetPosition:{x:10,y:40}})
    }
    await expect(button(/^Edit phase 1 · Quiet break/)).toBeVisible()
    await click('Protocol builder')
    await expect(page.getByLabel('Phase name')).toHaveValue('Quiet break')
    await expect(page.getByLabel('Duration in seconds')).toHaveValue(touch?'45':'30')
    await expect(page.getByLabel('Participant instructions')).toHaveValue('Rest quietly.')
    await click('Remove')
    await expect(button(/^Edit phase 1 · Welcome/)).toBeVisible()
    if(!touch){
      await page.clock.install()
      await click('Researcher setup')
      await page.getByPlaceholder('Name this experiment').fill('Breathing only')
      const remove=i=>click(new RegExp('^Delete phase '+i+' ·'))
      for(const i of [15,12,11,10,9,8,7,6,5,3]) await remove(i)
      for(const [i,reason] of [[1,/Welcome and consent/],[2,/Camera calibration/]]){
        await remove(i)
        await expect(page.getByRole('alert').filter({hasText:reason})).toBeVisible()
        await expect(button('Run session')).toBeDisabled()
        await click('Undo deletion')
      }
      await click('Save draft')
      await click('Run session')
      await page.getByRole('checkbox',{name:/voluntarily/}).check()
      await click('Continue to setup')
      for(const box of await editor.getByRole('checkbox').all())await box.check()
      await click('Continue to camera setup')
      await click('Continue without camera')
      await click('7')
      await page.clock.fastForward(120200)
      await click('2')
      await expect(page.getByRole('heading',{name:'Session complete'})).toBeVisible()
    }
    assert.deepEqual(errors,[])
    console.log('Passed favicon and timeline on '+(touch?'touch':'desktop'))
    await page.close()
  }
}finally{
  await browser.close()
  await server.close()
}
