import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(7000)
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:8080')
  await page.getByRole('button', { name: 'Play' }).waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.equal(await page.title(), 'Solfeggio Studio — Loop Generator')
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [820, 1050],
    [320, 640],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
    await page.screenshot({ path: join(tmpdir(), 'solfeggio-' + width + '.png'), fullPage: true })
  }
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('How it works')
  await page.getByText('Choose your tones', { exact: false }).waitFor()
  await click('Close')
  await click('Switch to dark mode')
  await click('Play')
  await page.waitForFunction(() => document.querySelector('time').textContent === '00:01')
  await click('963 Hz')
  await click('Mute')
  await click('Unmute')
  await click('Pause')
  await click('10 s')
  await click('Repeat')
  await click('Play')
  await page.getByLabel('Playback position').press('End')
  await page.getByRole('button', { name: 'Play' }).waitFor()
  for (const ext of ['mp3', 'wav']) {
    await page.getByLabel('Format').selectOption(ext)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.download').click(),
    ])
    assert.ok(download.suggestedFilename().includes('963Hz-10s'))
    assert.ok(download.suggestedFilename().endsWith('.' + ext))
    assert.ok((await stat(await download.path())).size > 150000)
  }
  await click('Switch to light mode')
  await click('Mix')
  await click('528 Hz')
  await click('285 Hz')
  await click('Play')
  await page.getByLabel('Volume for 963 Hz').press('Home')
  await page.getByLabel('Volume for 528 Hz').press('ArrowDown')
  await page.locator('#modulation').getByRole('switch').click()
  await page.getByLabel('Modulation depth').press('End')
  await page.getByLabel('Change rate').selectOption('500')
  await click('Randomize seed')
  assert.notEqual(await page.getByLabel('Modulation seed').inputValue(), '1')
  await page.getByLabel('Modulation seed').fill('42')
  await page.waitForFunction(() => document.querySelector('time').textContent === '00:01')
  await click('Pause')
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 840 })
    await page.waitForTimeout(100)
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
    await page.screenshot({ path: join(tmpdir(), 'solfeggio-mix-' + width + '.png'), fullPage: true })
  }
  const [mixDownload, req] = await Promise.all([
    page.waitForEvent('download'),
    page.waitForRequest((r) => r.url().includes('/api/v1/mix/')),
    page.locator('.download').click(),
  ])
  const params = new URL(req.url()).searchParams
  assert.equal(params.get('levels'), '0,70,0,0,69,0,0,0,0')
  assert.equal(params.get('depth'), '100')
  assert.equal(params.get('stepMs'), '500')
  assert.ok(mixDownload.suggestedFilename().includes('285-528Hz-mod42'))
  await click('Modulation for 528 Hz')
  await page.getByLabel('Modulation depth').press('Home')
  await page.getByLabel('Change rate').selectOption('5000')
  await page.getByLabel('Modulation seed').fill('748')
  await click('Modulation for 285 Hz')
  await page.locator('#modulation').getByRole('switch').click()
  await click('Presets')
  await page.getByLabel('Preset name').fill('My mix')
  await click('Save')
  await click('Save')
  await click('Cancel')
  const [backup] = await Promise.all([page.waitForEvent('download'), click('Export JSON My mix')])
  const file = await backup.path()
  await page.screenshot({ path: join(tmpdir(), 'solf-presets.png'), fullPage: true })
  await page.reload()
  await click('Presets')
  await click('Load My mix')
  assert.equal(await page.getByLabel('Volume for 528 Hz').inputValue(), '69')
  assert.equal(await page.getByLabel('Volume for 963 Hz').inputValue(), '0')
  assert.equal(await page.getByLabel('Modulation seed').inputValue(), '42')
  assert.equal(await page.getByLabel('Format').inputValue(), 'wav')
  await click('Modulation for 285 Hz')
  assert.equal(await page.locator('#modulation').getByRole('switch').getAttribute('aria-checked'), 'false')
  await click('Edit modulation for 528 Hz')
  assert.equal(await page.getByLabel('Modulation depth').inputValue(), '1')
  assert.equal(await page.getByLabel('Change rate').inputValue(), '5000')
  assert.equal(await page.getByLabel('Modulation seed').inputValue(), '748')
  await page.getByText('Custom · 527.9–528.1 Hz').waitFor()
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 840 })
    await page.waitForTimeout(100)
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
    await page.screenshot({ path: join(tmpdir(), 'solf-channel-' + width + '.png'), fullPage: true })
  }
  const [customDownload, customReq] = await Promise.all([
    page.waitForEvent('download'),
    page.waitForRequest((r) => r.url().includes('/api/v1/mix/')),
    page.locator('.download').click(),
  ])
  const overrides = JSON.parse(new URL(customReq.url()).searchParams.get('overrides'))
  assert.deepEqual(overrides['528'], { depth: 1, stepMs: 5000, seed: 748 })
  assert.equal(overrides['285'].depth, 0)
  assert.ok(customDownload.suggestedFilename().includes('mod-mix'))
  await click('Use shared settings')
  assert.equal(await page.getByLabel('Modulation depth').inputValue(), '100')
  await click('Presets')
  await click('Save')
  await click('Overwrite')
  await click('Delete My mix')
  await click('Delete')
  await page.getByText('My presets (0)').waitFor()
  await page
    .getByLabel('Preset file')
    .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await page.getByRole('alert').waitFor()
  await page.getByLabel('Preset file').setInputFiles(file)
  await click('Modulation for 528 Hz')
  assert.equal(await page.getByLabel('Modulation seed').inputValue(), '748')
  await click('Shared')
  await click('285 Hz')
  await click('528 Hz')
  assert.ok(await page.locator('.download').isDisabled())
  await click('Solo')
  assert.ok(await page.locator('.download').isEnabled())
  assert.deepEqual(errors, [])
  console.log(
    'OK: presets and JSON, per-tone overrides, solo, mix, modulation, 5 viewports, controls, timer, help, MP3 and WAV downloads',
  )
} finally {
  await browser.close()
}
