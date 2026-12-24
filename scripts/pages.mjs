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
    if (r.url().endsWith('.wasm')) wasm = true
  })
  page.setDefaultTimeout(45000)
  await page.goto(process.env.PAGES_URL || server.resolvedUrls.local[0])
  await page.getByText('Launch Studio').click()
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('Play')
  await page.waitForFunction(() => document.querySelector('time').textContent !== '00:00')
  await click('Pause')
  await click('Mix')
  await click('285 Hz')
  await page.getByRole('switch').click()
  await click('10 s')
  for (const format of ['wav', 'mp3']) {
    await page.getByLabel('Format').selectOption(format)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.download').click(),
    ])
    const file = await readFile(await download.path())
    assert(download.suggestedFilename().endsWith('.' + format))
    assert.equal(wasm, format === 'mp3')
    if (format === 'wav') {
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
