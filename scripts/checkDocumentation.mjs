import {chromium,expect} from '@playwright/test'
import {preview} from 'vite'

const server=await preview({preview:{host:'127.0.0.1',port:4291}})
const browser=await chromium.launch({channel:'chrome'})
try {
  for(const width of [1360,390]){
    const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<500})
    page.setDefaultTimeout(5000)
    await page.goto(server.resolvedUrls.local[0])
    await page.getByRole('button',{name:'Documentation'}).click()
    const article=page.locator('main article')
    const buttons=article.getByRole('button',{name:/^Enlarge /})
    await expect(buttons).toHaveCount(19)
    for(const button of await buttons.all()){
      await button.scrollIntoViewIfNeeded()
      await button.locator('img').evaluate(img=>img.decode())
      if(width<500)await button.tap()
      else await button.click()
      const dialog=page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await dialog.locator('img').evaluate(img=>img.decode())
      await dialog.getByRole('button',{name:'Close'}).click()
      await expect(button).toBeFocused()
    }
    await article.getByRole('link',{name:'Compare conditions'}).click()
    await expect(article.getByRole('heading',{name:'Compare conditions'})).toBeInViewport()
    await article.locator('details summary').first().click()
    await expect(article.locator('details p').first()).toBeVisible()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    console.log('Verified 19 screenshots, navigation and notes at width',width)
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
