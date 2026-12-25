import { readFile } from 'node:fs/promises'
import { bankFile, bankCrc } from '../dist/bank.js'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { setFrame } from '../dist/link.js'
import { initialStudio } from '../dist/presets.js'

const emptyBank = new Uint8Array(2696)
emptyBank.set([83, 76, 66, 2])
const crc = bankCrc(emptyBank)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
try {
  for (const mode of ['unavailable', 'denied', 'connected', 'live']) {
    const page = await browser.newPage({ viewport: { width: 320, height: 680 } })
    page.setDefaultTimeout(2500)
    await page.route('https://studio.test/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      await route.fulfill({ path: 'dist/client' + (path === '/' ? '/index.html' : path) })
    })
    await page.addInitScript(
      ({ mode, frame, chunks }) => {
        const input = Object.assign(new EventTarget(), {
          name: 'SOL-1',
          state: 'connected',
          close: async () => {},
        })
        const output = {
          name: 'SOL-1',
          state: 'connected',
          close: async () => {},
          send(request) {
            // The same MIDI input carries fm1-base display traffic during
            // scene sync, diagnostics and every chunk of a bank transfer.
            for (const data of [
              [240, 0, 50, 65, 34, 0, 0, 64, 0, 1, 94, 63, 127, 1, 247],
              [240, 0, 50, 69, 66, 0, 0, 0, 0, 0, 2, 4, 0, 0, 88, 10, 64, 19, 1, 247],
              [240, 0, 50, 73, 58, 0, 0, 0, 0, 1, 96, 7, 8, 0, 0, 0, 6, 247],
            ]) {
              input.dispatchEvent(
                Object.assign(new Event('midimessage'), { data: Uint8Array.from(data) }),
              )
            }
            if (request[6] !== frame[6]) return
            if (request[7] === 15) {
              window.statusReads++
              if (window.noStatus) return // Earlier v2 builds ignore the optional request.
              const d = [...request.slice(0, 7), 16, request[8], 1, window.statusFlags, 7]
              d.push(-d.slice(1).reduce((a, b) => a + b, 0) & 127, 247)
              input.dispatchEvent(
                Object.assign(new Event('midimessage'), { data: Uint8Array.from(d) }),
              )
              return
            }
            if (request[7] === 13) {
              const fields = [
                0x1234, 0, 1, 64, 16384, 0, 64, 0, 0, 64, 32, 0, 0, 0, 112, 0, 0, 0, 0, 0, 0, 0,
              ]
              const d = [
                ...request.slice(0, 7),
                14,
                request[8],
                1,
                4,
                ...fields.flatMap((v) =>
                  Array.from({ length: 5 }, (_, i) => (v >>> (7 * i)) & 127),
                ),
              ]
              d.push(-d.slice(1).reduce((a, b) => a + b, 0) & 127, 247)
              input.dispatchEvent(
                Object.assign(new Event('midimessage'), { data: Uint8Array.from(d) }),
              )
              return
            }
            if (request[7] === 5) {
              const d = [...request.slice(0, 7), 6, request[8], 1, 5, ...Array(80).fill(0)]
              d[26] = 64
              d.push(-d.slice(1).reduce((a, b) => a + b, 0) & 127, 247)
              input.dispatchEvent(
                Object.assign(new Event('midimessage'), { data: Uint8Array.from(d) }),
              )
              return
            }
            if (request[7] === 8 || request[7] === 9) {
              const writing = request[7] === 9
              const d = [
                ...request.slice(0, 7),
                writing ? 11 : 10,
                request[8],
                request[9],
                0,
                ...chunks,
              ]
              if (writing) window.staged++
              else d.push(...Array(84).fill(0))
              d.push(-d.slice(1).reduce((a, b) => a + b, 0) & 127, 247)
              input.dispatchEvent(
                Object.assign(new Event('midimessage'), { data: Uint8Array.from(d) }),
              )
              return
            }
            if (request[7] === 2) {
              frame = request.slice()
              if (frame[6] === 2) frame[84]++
              window.writes++
            }
            frame[7] = 3
            frame[8] = request[8]
            frame[frame.length - 2] = -frame.slice(1, -2).reduce((a, b) => a + b, 0) & 127
            input.dispatchEvent(
              Object.assign(new Event('midimessage'), { data: Uint8Array.from(frame) }),
            )
          },
        }
        window.statusReads = 0
        window.statusFlags = 31
        window.staged = 0
        window.calls = 0
        window.writes = 0
        window.edit = () => {
          frame[84]++
          frame[59] = 43
        }
        Object.defineProperty(navigator, 'requestMIDIAccess', {
          value:
            mode === 'unavailable'
              ? undefined
              : async () => {
                  window.calls++
                  if (mode === 'denied') throw new DOMException('Denied', 'NotAllowedError')
                  return Object.assign(new EventTarget(), { inputs: [input], outputs: [output] })
                },
        })
      },
      {
        mode,
        chunks: Array.from({ length: 5 }, (_, i) => (crc >>> (7 * i)) & 127),
        frame: setFrame({ ...initialStudio, hz: 963 }, 1, mode === 'live' ? 1 : undefined),
      },
    )
    await page.goto('https://studio.test/')
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    await click('SOL-1')
    assert.equal(await page.evaluate(() => window.calls), 0)
    if (mode === 'unavailable') await page.getByText(/Web MIDI is unavailable/).waitFor()
    else {
      await click('Connect')
      if (mode === 'denied') await page.getByRole('alert').waitFor()
      else {
        await click('Read from FM-1')
        await page.getByText(/Loaded into Studio/).waitFor()
        await click('Send to FM-1')
        await page.getByText(/Sent to RAM/).waitFor()
        if (mode === 'live') {
          const toggle = page.getByRole('switch', { name: 'Live Sync' })
          assert.equal(await toggle.getAttribute('aria-checked'), 'false')
          const refresh = page.getByRole('button', { name: 'Refresh status' })
          assert.equal(await page.evaluate(() => window.statusReads), 0)
          await toggle.click()
          assert.equal(await refresh.isDisabled(), true)
          assert.equal(
            await page.getByRole('button', { name: 'Download diagnostics' }).isDisabled(),
            true,
          )
          assert.equal(
            await page.getByRole('button', { name: 'Download session report' }).isDisabled(),
            true,
          )
          await click('Close')
          await page.getByLabel('Reverb', { exact: true }).press('ArrowRight')
          await page.waitForFunction(() => window.writes === 2)
          await page.evaluate(() => window.edit())
          await page.waitForFunction(
            () => document.querySelector('[aria-label="Volume for 963 Hz"]')?.value === '43',
          )
          assert.equal(await page.evaluate(() => window.writes), 2)
          await click('SOL-1')
          await toggle.click()
          assert.equal(await page.evaluate(() => window.statusReads), 0)
          await refresh.click()
          const panel = page.getByRole('region', { name: 'FM-1 output' })
          const details = panel.locator('dd')
          await panel.getByText(/Snapshot at/).waitFor()
          assert.deepEqual(await details.allTextContents(), [
            'Bluetooth', 'Playing', 'Connected', 'On', 'View', 'On',
          ])
          assert.ok(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth))
          await page.evaluate(() => { window.statusFlags = 40 })
          await refresh.click()
          await panel.getByText('Local FM-1').waitFor()
          assert.deepEqual(await details.allTextContents(), [
            'Local FM-1', 'Stopped', 'Connected', 'Off', 'Control', 'Off',
          ])
          await page.evaluate(() => { window.noStatus = true })
          await refresh.click()
          assert.equal(await page.getByRole('button', { name: 'Backup bank' }).isDisabled(), true)
          await panel.getByText(/Older firmware/).waitFor({ timeout: 5000 })
          assert.equal(await details.count(), 0)
          assert.equal(await page.evaluate(() => window.statusReads), 3)
          const report = page.waitForEvent('download')
          await click('Download diagnostics')
          const diagnostics = JSON.parse(await readFile(await (await report).path(), 'utf8'))
          assert.equal(diagnostics.source, 'host')
          assert.equal(diagnostics.activeBlocks, 64)
          assert.equal(diagnostics.playing, true)
          assert.equal(await page.evaluate(() => window.writes), 2)
          const sessionDownload = page.waitForEvent('download')
          await click('Download session report')
          const session = JSON.parse(await readFile(await (await sessionDownload).path(), 'utf8'))
          assert.equal(session.fxPeaks[0].peakUs, 5)
          assert.equal(session.captureBlocks, 0)
          assert.equal(session.recentSceneBlocks, 32)
          assert.equal(await page.evaluate(() => window.writes), 2)
          const downloading = page.waitForEvent('download')
          await click('Backup bank')
          const downloaded = await downloading
          const path = await downloaded.path()
          assert.deepEqual(await readFile(path), Buffer.from(bankFile(emptyBank)))
          const choosing = page.waitForEvent('filechooser')
          await click('Restore bank')
          await (await choosing).setFiles(path)
          await page.getByText(/Bank staged/).waitFor()
          assert.equal(await page.evaluate(() => window.staged), 32)
        } else {
          assert.equal(await page.getByRole('button', { name: 'Download diagnostics' }).count(), 0)
          assert.equal(
            await page.getByRole('button', { name: 'Download session report' }).count(),
            0,
          )
          assert.equal(await page.getByRole('button', { name: 'Refresh status' }).count(), 0)
          await click('Disconnect')
        }
      }
    }
    await click('Close')
    await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
    if (mode === 'connected')
      assert.equal(
        await page
          .getByRole('button', { name: '963 Hz', exact: true })
          .getAttribute('aria-pressed'),
        'true',
      )
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    await page.close()
    console.log('SOL-1 dialog OK:', mode)
  }
} finally {
  await browser.close()
}
