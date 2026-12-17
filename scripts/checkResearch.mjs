import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const server = process.argv[2]
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 4280 } })
const browser = await chromium.launch({ channel: process.env.LAB_BROWSER || 'chrome' })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(10000)
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const field = (name) =>
    ['Condition A', 'Condition B', 'Destination'].includes(name)
      ? page.getByRole('combobox', { name, exact: true }).first()
      : page.getByLabel(name, { exact: true }).first()
  const show = (name) => expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  const file = async (name) => {
    const pending = page.waitForEvent('download')
    await click(name)
    const item = await pending
    const body = await readFile(await item.path())
    assert.ok(body.length > 0)
    return body
  }
  const upload = async (name, buffer) => {
    await page.getByRole('button', { name: /Import Dataset/ }).click()
    await page
      .locator('dialog input[type=file]')
      .setInputFiles({
        name,
        mimeType: name.endsWith('json') ? 'application/json' : 'text/csv',
        buffer,
      })
  }
  await page.goto(process.argv[2] || server.resolvedUrls.local[0])
  for (const i of [1, 2, 3]) {
    const rows = Array.from({ length: 60 }, (_, k) =>
      [k * 1000, 60 + (k % 3) + i + (k >= 20 ? 8 : 0) - (k >= 40 ? i : 0)].join(','),
    )
    await upload('Field.csv', Buffer.from(['time,HR', ...rows].join('\n')))
    if (i > 1) await field('Destination').selectOption({ label: 'Field' })
    await field('Participant code').fill('P0' + i)
    for (const [j, name] of ['Baseline', 'Arithmetic', 'Rest'].entries()) {
      await click('Add phase')
      const last = (label) => page.getByLabel(label, { exact: true }).last()
      await last('Name').fill(name)
      await page
        .getByRole('combobox', { name: 'Type', exact: true })
        .last()
        .selectOption(['resting-baseline', 'stress', 'recovery'][j])
      await last('End (s)').fill(String(20 * (j + 1)))
    }
    await click('Review import')
    await click('Save import')
    await show('Export session')
    if (i < 3) await click('Study Library')
  }
  await page.getByText('Export session').click()
  for (const label of [
    'Measurements CSV',
    'Events CSV',
    'Recovery CSV',
    'Phases CSV',
    'Session JSON',
    'Download PNG',
  ])
    await file(label)
  await click('Signal Analysis')
  await field('Trailing samples').fill('3')
  await field('Until (s)').fill('30')
  const filtered = await file('Export processed CSV')
  assert.equal(filtered.toString().split('\n').length, 31)
  await click('Comparisons')
  await field('Condition A').selectOption('Arithmetic')
  await field('Condition B').selectOption('Rest')
  await expect(page.getByText(/3 paired participants/)).toBeVisible()
  await expect(page.getByText(/paired t\(2\)/)).toBeVisible()
  await file('Export statistics')
  await click('Manage')
  const backup = await file('Back up study')
  assert.equal(JSON.parse(backup).sessions.length, 3)
  await click('Study Library')
  await upload('restore.json', backup)
  await click('Restore copy')
  await show('Field (restored)')
  await click('Manage')
  page.once('dialog', (d) => d.accept())
  await click('Delete session')
  await show('No recorded sessions available for this participant.')
  await click('Manage')
  await click('Archive study')
  await click('Manage')
  await show('Unarchive')
  await click('Unarchive')
  await show('No recorded sessions available for this participant.')
  await click('Manage')
  await click('Duplicate with data')
  await show('Field (restored) (copy)')
  await click('Manage')
  await field('Anonymous code').fill('Renamed')
  await click('Save participant')
  await expect(page.getByRole('combobox',{name:'Participant',exact:true})).toHaveValue(/.+/)
  await click('Manage')
  const duplicate=JSON.parse(await file('Back up study'))
  assert.equal(duplicate.sessions.length,2)
  assert.equal(duplicate.signals.length,2)
  assert.equal(duplicate.study.participants[0].code,'Renamed')
  await click('Settings')
  await field('Response limit (s)').fill('9')
  await click('Save preferences')
  await page.reload()
  await click('Virtual Lab')
  await expect(field('Answer limit (s)')).toHaveValue('9')
  await page.getByPlaceholder('Name this experiment').fill('Version check')
  await click('Save draft')
  await show('Draft saved on this device.')
  await field('Answer limit (s)').fill('8')
  await click('Save draft')
  await show('Draft saved on this device.')
  await click('Analytics Dashboard')
  await click('Manage')
  await page.getByText(/Protocol history/).click()
  assert.equal(JSON.parse(await file('Export v1')).deadline,9)
  await click('Restore v1')
  await show('No recorded sessions available for this participant.')
  await click('Virtual Lab')
  await expect(field('Answer limit (s)')).toHaveValue('9')
  await click('Documentation')
  await show('Methods and sources')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Study Library')
  await click('Field')
  await click('Comparisons')
  await expect(page.getByText(/3 paired participants/)).toBeVisible()
  assert.deepEqual(errors, [])
  console.log(
    'Passed production import, export, statistics, backup, restore, deletion, archive, preferences, documentation and mobile comparisons.',
  )
} finally {
  await browser.close()
  await server?.close()
}
