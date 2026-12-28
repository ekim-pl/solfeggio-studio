import { cp, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
// Keep downloads on the project page, outside the installed app's cache.
for (const name of ['Cosmic.bank.json', 'Neptune-528.json', 'Cosmic.solbank']) {
  await cp('examples/' + name, 'dist/pages/banks/' + name)
}
const root = 'dist/pages/app'
await cp('pwa/icons', root + '/icons', { recursive: true })
await cp('pwa/manifest.webmanifest', root + '/manifest.webmanifest')
const html = await readFile(root + '/index.html', 'utf8')
await writeFile(
  root + '/index.html',
  html.replace(
    '</head>',
    `  <meta name="application-version" content="${version}" />
    <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="apple-touch-icon" href="./icons/180.png" />
  </head>`,
  ),
)

const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && !entry.name.endsWith('.md') && entry.name !== 'sw.js')
  .map((entry) => (entry.parentPath + '/' + entry.name).slice(root.length + 1).replaceAll('\\', '/'))
  .sort()
const wasm = files.find((file) => file.startsWith('assets/ffmpeg-core') && file.endsWith('.wasm'))
if (!wasm) throw Error('Missing MP3 encoder')
const shell = files.filter((file) => file !== wasm)
const worker = await readFile('pwa/worker.js', 'utf8')
const hash = createHash('sha256').update(worker).update(JSON.stringify(files))
for (const file of shell) hash.update(await readFile(root + '/' + file))
const config = { shell, wasm, version: version + '-' + hash.digest('hex').slice(0, 16) }
await writeFile(root + '/sw.js', 'const config = ' + JSON.stringify(config) + '\n' + worker)
