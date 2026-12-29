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
  await page.getByRole('link', { name: 'Preset banks' }).click()
  assert.equal(new URL(page.url()).hash, '#banks')
  await page.reload()
  const banks = page.locator('#banks')
  await banks.waitFor()
  assert(await banks.evaluate(section => section.getBoundingClientRect().top < innerHeight))
  await page.setViewportSize({width: 320, height: 740})
  assert(await banks.evaluate(section => section.getBoundingClientRect().right <= innerWidth))
  for (const name of ['Cosmic.bank.json', 'Neptune-528.json', 'Cosmic.solbank']) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      banks.locator('a[download="' + name + '"]').click(),
    ])
    assert.equal(download.suggestedFilename(), name)
    assert.deepEqual(await readFile(await download.path()), await readFile('examples/' + name))
  }
  for (const name of ['Nine-Six-120.slp', 'Nine-Solo-120.slp']) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('a[download="' + name + '"]').click(),
    ])
    assert.equal(download.suggestedFilename(), name)
    assert.deepEqual(await readFile(await download.path()), await readFile('public/' + name))
  }
  console.log('Three presets and two Composer downloads match the source files')
  await page.setViewportSize({width: 1280, height: 800})
  await page.getByText('Launch Studio').click()
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.getByText('Mixer and WAV ready offline').waitFor()
  const { version } = JSON.parse(await readFile('package.json', 'utf8'))
  assert.equal(await page.locator('meta[name=application-version]').getAttribute('content'), version)
  await page.locator('footer').getByText('v' + version, {exact:true}).waitFor()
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
  await click('SOL-1')
  await page.getByText('Projects · SLP1').click()
  for (const [label, tempo] of [['Open Composer demo', 80], ['Open Nine Solo', 120], ['Open Nine Six', 120]]) {
    await click(label)
    await page.locator('.composer').getByText(tempo + ' BPM', {exact:true}).first().waitFor()
    await click('Play mix')
    await page.locator('.composer [aria-current="step"]').first().waitFor()
    await click('Stop mix')
  }
  await page.keyboard.press('Escape')
  console.log('Offline Composer demo, Nine Solo, Nine Six, worklet and WASM playback OK')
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
  // Load both kinds of bank offline, then export the resulting tuned audio.
  await page.reload()
  await page.getByText('Ready offline · WAV and MP3').waitFor()
  await page.getByLabel('Tuning mode').selectOption({label:'Harmonic'})
  await page.getByText(/Neptune · major third/).waitFor()
  await click('Play')
  await page.waitForFunction(() => document.querySelector('time').textContent !== '00:00')
  await click('Pause')
  await page.getByLabel('Tuning mode').selectOption({label:'Hybrid'})
  await page.setViewportSize({width:320,height:780})
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await click('Neptune 528')
  await click('10 s')
  await click('Presets')
  await page.getByLabel('Preset name').fill('Neptune')
  await click('Save')
  await page.getByLabel('Include Neptune').check()
  for (const [button,filename] of [['Studio bank · JSON','test.json'],['SOL-1 · .solbank','test.solbank']]) {
    const [download] = await Promise.all([page.waitForEvent('download'),click(button)])
    const buffer = await readFile(await download.path())
    if (filename.endsWith('.solbank')) assert.equal(buffer.length,2700)
    await page.getByLabel('Preset file').setInputFiles({name:filename,mimeType:'application/octet-stream',buffer})
    await page.getByText(/Imported 1 presets/).waitFor()
    if (filename.endsWith('.json')) {
      await page.getByLabel('Include Neptune (2)').waitFor()
      await page.getByLabel('Include Neptune',{exact:true}).check()
    }
  }
  await click('Load U01')
  await page.getByText('52.86 Hz',{exact:true}).first().waitFor()
  await page.getByLabel('Format').selectOption('wav')
  const [cosmic] = await Promise.all([page.waitForEvent('download'),page.locator('.download').click()])
  assert(cosmic.suggestedFilename().includes('52.86-105.72-211.44-422.88-528-852Hz'))
  assert.equal((await readFile(await cosmic.path())).length,1920044)
  console.log('Offline tuning, duplicate-safe bank import, SOL-1 bank and Neptune WAV OK')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
