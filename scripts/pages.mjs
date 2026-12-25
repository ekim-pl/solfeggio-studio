import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const browser = await chromium.launch()
let server
try {
  if (!process.env.PAGES_URL)
    server = await preview({
      configFile: 'landing/vite.config.ts',
      preview: { host: '127.0.0.1', port: 0 },
    })
  const page = await browser.newPage()
  const errors = []
  let wasm = false
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  page.on('request', (r) => {
    if (r.url().includes('/api/')) errors.push(r.url())
    if (r.url().includes('ffmpeg-core') && r.url().endsWith('.wasm')) wasm = true
  })
  page.setDefaultTimeout(45000)
  await page.goto(process.env.PAGES_URL || server.resolvedUrls.local[0])
  await page.getByText('Launch Studio').click()
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.getByText('Mixer and WAV ready offline').waitFor()
  assert.equal(wasm, false)
  const cdp = await page.context().newCDPSession(page)
  const { errors: manifestErrors, data } = await cdp.send('Page.getAppManifest')
  assert.deepEqual(manifestErrors, [])
  assert.equal(JSON.parse(data).display, 'standalone')
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, [])
  await page.setViewportSize({ width: 320, height: 740 })
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await page.setViewportSize({ width: 1280, height: 800 })
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await page.context().setOffline(true)
  await page.reload()
  await page.getByText('Mixer and WAV ready offline').waitFor()
  await click('Play')
  await page.waitForFunction(() => document.querySelector('time').textContent !== '00:00')
  await click('Pause')
  await click('Mix')
  await click('285 Hz')
  await page.locator('#modulation').getByRole('switch').click()
  await click('10 s')
  for (const format of ['wav', 'mp3']) {
    if (format === 'mp3') {
      await page.context().setOffline(false)
      await click('Presets')
      await page.getByLabel('Preset name').fill('Offline test')
      await click('Save')
      await page.keyboard.press('Escape')
      await click('Save MP3 offline (~35 MB)')
      await page.getByText('Ready offline · WAV and MP3').waitFor({ timeout: 125000 })
      await page.context().setOffline(true)
      await page.reload()
      await page.getByText('Ready offline · WAV and MP3').waitFor()
      await click('Presets')
      await click('Load Offline test')
      assert.equal(await page.locator('#modulation').getByRole('switch').getAttribute('aria-checked'), 'true')
    }
    await page.getByLabel('Format').selectOption(format)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.download').click(),
    ])
    const file = await readFile(await download.path())
    assert(download.suggestedFilename().endsWith('.' + format))
    if (format === 'wav') {
      assert.equal(wasm, false)
      assert.equal(file.toString('ascii', 0, 4), 'RIFF')
      assert.equal(file.readUInt32LE(24), 48000)
      assert.equal(file.length, 960044)
    }
    const decoded = await page.evaluate(async (data) => {
      const context = new OfflineAudioContext(1, 1, 48000)
      const audio = await context.decodeAudioData(
        Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer,
      )
      return [
        audio.numberOfChannels,
        audio.duration,
        audio.getChannelData(0).some((x) => Math.abs(x) > 0.01),
      ]
    }, file.toString('base64'))
    assert.equal(decoded[0], 1)
    assert(Math.abs(decoded[1] - 10) < 0.1)
    assert(decoded[2])
    console.log(download.suggestedFilename(), file.length, decoded)
  }
  await page.getByRole('switch', { name: 'Stereo effects' }).click()
  await page.getByLabel('Format').selectOption('wav')
  const [stereo] = await Promise.all([page.waitForEvent('download'), page.locator('.download').click()])
  const wav = await readFile(await stereo.path())
  assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.length, 1920044)
  assert(wav.subarray(44).some(Boolean))
  await page.getByRole('switch', { name: 'Stereo effects' }).click()
  await page.getByLabel('Format').selectOption('mp3')
  await click('5 min')
  await page.locator('.download').click()
  await click('Cancel')
  await page.getByRole('button', { name: /Download MP3/ }).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  await page.getByLabel('Bitrate').selectOption('320')
  const [long] = await Promise.all([page.waitForEvent('download'), page.locator('.download').click()])
  assert(long.suggestedFilename().endsWith('-300s-320kbps.mp3'))
  const size = (await readFile(await long.path())).length
  assert(Math.abs(size - 12000000) < 5000)
  console.log('Five-minute MP3 after cancellation', size)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
