// Exercise two real Studio pages with one shared, revisioned Web MIDI device.
// Hold both SETs until they are pending to force a deterministic collision.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { setFrame, frame } from '../dist/link.js'
import { initialStudio } from '../dist/presets.js'

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
try {
  const editors = []
  const pending = []
  let current = setFrame(initialStudio, 0, 1)
  let writes = 0
  for (const name of ['Random', 'Evolve']) {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    await page.route('https://studio.test/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      await route.fulfill({ path: 'dist/client' + (path === '/' ? '/index.html' : path) })
    })
    await page.exposeFunction('sendToDevice', async (request) => {
      if (request[7] === 1) return frame(3, request[8], current.slice(9, 86), 2)
      return new Promise((resolve) => {
        pending.push({ name, request, resolve })
        if (pending.length !== 2) return
        for (const p of pending.sort((a, b) => b.name.localeCompare(a.name))) {
          const stale = current[84] !== p.request[84] || current[85] !== p.request[85]
          if (!stale) {
            current = p.request.slice()
            current[84]++
            writes++
          }
          p.resolve(frame(stale ? 4 : 3, p.request[8], current.slice(9, 86), 2))
        }
      })
    })
    await page.addInitScript(() => {
      const port = { name: 'SOL-1', state: 'connected', close: async () => {} }
      const input = Object.assign(new EventTarget(), port)
      const output = {
        ...port,
        async send(request) {
          const data = Uint8Array.from(await window.sendToDevice(request))
          input.dispatchEvent(Object.assign(new Event('midimessage'), { data }))
        },
      }
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => Object.assign(new EventTarget(), { inputs: [input], outputs: [output] }),
      })
    })
    await page.goto('https://studio.test/')
    const button = (label) => page.getByRole('button', { name: label, exact: true })
    for (const label of ['SOL-1', 'Connect', 'Read from FM-1']) await button(label).click()
    await page.getByText(/Loaded into Studio/).waitFor()
    await page.getByRole('switch', { name: 'Live Sync' }).click()
    await button('Close').click()
    editors.push({ page, name, button })
  }
  await Promise.all(editors.map(({ name, button }) => button(name).click()))
  const [a, b] = editors
  await b.page.getByText(/device changed/i).waitFor()
  await b.button('Close').click()
  assert.equal(await b.button('Evolve').getAttribute('aria-pressed'), 'true')
  assert.equal(await a.button('Random').getAttribute('aria-pressed'), 'true')
  assert.equal(writes, 1)
  assert.equal(current[83], 26)
  await a.button('SOL-1').click()
  await a.button('Disconnect').click()
  console.log('Two Studio editors preserved their respective changes, one accepted SET.')
} finally {
  await browser.close()
}
