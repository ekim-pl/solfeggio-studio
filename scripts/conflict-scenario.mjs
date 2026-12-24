// Exercise two real Studio pages with one shared, revisioned Web MIDI device.
// Deliver every reply to both tabs, including replies with the same request ID.
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { setFrame, frame } from '../dist/link.js'
import { initialStudio } from '../dist/presets.js'
import { fileURLToPath } from 'node:url'

function simulation() {
  let current = setFrame(initialStudio, 0, 1)
  return async (request) => {
    if (request[7] === 1) return frame(3, request[8], current.slice(9, 86), 2)
    const stale = current[84] !== request[84] || current[85] !== request[85]
    if (!stale) {
      current = request.slice()
      current[84]++
    }
    return frame(stale ? 4 : 3, request[8], current.slice(9, 86), 2)
  }
}

export async function exerciseConflict(exchange = simulation()) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
  try {
    const context = await browser.newContext()
    const editors = []
    const writes = []
    let inFlight = 0, peak = 0
    // A single cable delivers replies sequentially. Delay the first SET
    // so the other tab attempts its own edit at the original revision.
    let cable = Promise.resolve()
    for (const name of ['Random', 'Evolve']) {
      const page = await context.newPage()
      page.setDefaultTimeout(5000)
      await page.route('https://studio.test/**', async (route) => {
        const path = new URL(route.request().url()).pathname
        const asset = '../dist/client' + (path === '/' ? '/index.html' : path)
        await route.fulfill({ path: fileURLToPath(new URL(asset, import.meta.url)) })
      })
      await page.exposeFunction('sendToDevice', (request) => {
        peak = Math.max(peak, ++inFlight)
        cable = cable.then(async () => {
          if (request[7] === 2 && !writes.length) await sleep(350)
          const reply = Array.from(await exchange(request))
          if (request[7] === 2) writes.push({ name, request, reply })
          inFlight--
          // Deliver to observers first so a new transaction cannot start
          // while this reply is still being broadcast.
          for (const target of [...editors.map(e => e.page).filter(p => p !== page), page])
            await target.evaluate(data => window.receiveMidi(data), reply)
        })
        return cable
      })
      await page.addInitScript(() => {
        const port = { name: 'SOL-1', state: 'connected', close: async () => {} }
        const input = Object.assign(new EventTarget(), port)
        window.receiveMidi = bytes => input.dispatchEvent(
          Object.assign(new Event('midimessage'), { data: Uint8Array.from(bytes) }),
        )
        const output = { ...port, send: request => window.sendToDevice(request) }
        Object.defineProperty(navigator, 'requestMIDIAccess', {
          value: async () => Object.assign(new EventTarget(), { inputs: [input], outputs: [output] }),
        })
      })
      await page.goto('https://studio.test/')
      const button = (label) => page.getByRole('button', { name: label, exact: true })
      for (const label of ['SOL-1', 'Connect', 'Read from FM-1']) await button(label).click()
      await page.getByText(/Loaded into Studio/).waitFor()
      editors.push({ page, name, button })
    }
    await Promise.all(editors.map(async ({ name, page, button }) => {
      await page.getByRole('switch', { name: 'Live Sync' }).click()
      await button('Close').click()
      await button(name).click()
    }))
    await Promise.race(editors.map(({ page }) => page.getByText(/device changed/i).waitFor()))
    await cable
    assert.equal(peak, 1, 'Overlapping requests from two Studio tabs')
    assert.equal(writes.length, 2)
    const [a, b] = writes
    assert.deepEqual(a.request.slice(84, 86), b.request.slice(84, 86))
    assert.deepEqual(writes.map(w => w.reply[7]), [3, 4])
    assert.equal(a.reply[83], a.name === 'Random' ? 26 : 18)
    assert.deepEqual(a.reply.slice(9, 86), b.reply.slice(9, 86))
    const loser = editors.find(e => e.name === b.name)
    await loser.page.getByText(/device changed/i).waitFor()
    await loser.button('Close').click()
    for (const { name, button } of editors)
      assert.equal(await button(name).getAttribute('aria-pressed'), 'true')
    const winner = editors.find(e => e.name === a.name)
    await winner.button('SOL-1').click()
    await winner.button('Disconnect').click()
    await cable
    return a.reply
  } finally {
    await browser.close()
  }
}
