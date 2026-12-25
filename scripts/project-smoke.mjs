import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH})
try {
  const page = await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(7500)
  await page.route('https://studio.test/**',route=>{
    const path=new URL(route.request().url()).pathname
    return route.fulfill({path:'dist/client'+(path==='/'?'/index.html':path)})
  })
  await page.addInitScript(()=>{
    if(location.search==="?standalone"){Object.defineProperty(navigator,"requestMIDIAccess",{value:undefined});return}
    const port=(id)=>({id,name:'SOL-1',state:'connected',open:async()=>{throw Error('busy')},close:async()=>{}})
    Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>({
      inputs:[port('in-A'),port('in-B')],outputs:[port('out-A'),port('out-B')]
    })})
  })
  await page.goto('https://studio.test/')
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('SOL-1')
  await click('Connect')
  await page.getByRole('combobox',{name:'Input',exact:true}).selectOption('in-B')
  await page.getByRole('combobox',{name:'Output',exact:true}).selectOption('out-B')
  await click('Connect')
  await page.getByText(/MIDI port busy/).waitFor()
  await page.getByText('Projects · SLP1').click()
  await click('Open example')
  await page.getByRole('combobox',{name:'Editor',exact:true}).selectOption({label:'Keys'})
  await click('Preview key')
  await page.getByText('Download WAV').waitFor()
  await click('Save locally')
  await page.getByText('Saved on this browser').waitFor()
  await click('Render WAV')
  await page.getByText('Download WAV').waitFor()
  const size=await page.locator('.projects audio').evaluate(async a=>(await (await fetch(a.src)).blob()).size)
  assert.equal(size,15*44100*4+44)
  await page.goto('https://studio.test/?standalone')
  assert.equal(await page.evaluate(()=>typeof navigator.requestMIDIAccess),'undefined')
  await click('SOL-1')
  await page.getByText('Projects · SLP1').click()
  await click('Show library')
  await click('Session')
  await page.getByText('Project ready').waitFor()
  await click('Render WAV')
  await page.getByText('Download WAV').waitFor()
  const restoredSize=await page.locator('.projects audio').evaluate(async a=>(await (await fetch(a.src)).blob()).size)
  assert.equal(restoredSize,size)
  console.log('Standalone reload and WAV without Web MIDI OK')
  console.log('Two ports, busy detection, offline library, key preview and worker WAV OK')
} finally { await browser.close() }
