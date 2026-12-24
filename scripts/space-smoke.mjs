import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(4500)
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:8080')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('switch', { name: 'Stereo effects' }).click()
  await click('Drone')
  assert.equal(await page.getByLabel('Motion', { exact: true }).isDisabled(), true)
  await click('Evolve')
  assert.equal(await page.getByLabel('Motion', { exact: true }).inputValue(), '45')
  await click('Random')
  await page.getByLabel('Modulation seed', { exact: true }).fill('532')
  await page.getByLabel('Reverb', { exact: true }).press('ArrowRight')
  await page.getByLabel('Pan for 528 Hz').press('Home')
  await click('Play')

  await page.waitForFunction(() => document.querySelector('time').textContent === '00:01')
  await click('Pause')
  await click('Presets')
  await page.getByLabel('Preset name').fill('Stereo')
  await click('Save')
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('solfeggio:preset:v1:stereo')),
  )
  assert.equal(stored.version, 2)
  assert.equal(stored.settings.fx.mode, 'random')
  assert.equal(stored.settings.mod.seed, 532)
  assert.equal(stored.settings.fx.pan[4], 0)
  assert.equal(stored.settings.fx.reverb, 1)
  assert.equal(await page.getByLabel('Unsaved changes').count(), 0)
  await click('Close')
  for (const width of [320, 390, 860, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  }
  await page.getByRole('switch', { name: 'Stereo effects' }).click()
  await click('Presets')
  await page.getByLabel('Preset name').fill('Dry')
  await click('Save')
  const dry = await page.evaluate(() => JSON.parse(localStorage.getItem('solfeggio:preset:v1:dry')))
  assert.equal(dry.version, 1)
  assert.ok(!('fx' in dry.settings))
  assert.deepEqual(errors, [])
  console.log('Stereo playback, v2 save and 4 viewports OK')
} finally {
  await browser.close()
}
