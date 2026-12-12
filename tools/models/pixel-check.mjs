// Shows PNG pictures at their real sizes on light and dark backgrounds, with headless Chrome (no npm packages):
//   node tools/models/pixel-check.mjs <name> <sizes> <label>=<file>[+<file>…] [<label>=<file> …]
//   node tools/models/pixel-check.mjs token-pixels 24,32,48 token=client/public/models/markers/token.png
//   node tools/models/pixel-check.mjs old-vs-new 48,128 old=tools/models/out/old.png new=coin_bundle.png
//   node tools/models/pixel-check.mjs row 24,32 "three in a row=token.png+token.png+token.png"
// Writes tools/models/out/<name>.png (every picture at every size, one row per background; files joined
// with + stand side by side, as in a row of icons) and tools/models/out/<name>-zoom.png (the same sheet
// three times larger, without smoothing, to read the pixels). File paths are relative to the repo root;
// a bare file name is looked up in client/public/models/markers.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const markersDir = path.join(root, 'client/public/models/markers')
const outDir = path.join(here, 'out')
const debugPort = Number(process.env.MODELS_CHROME_PORT ?? 9335)
const [name, sizeList, ...groupArguments] = process.argv.slice(2)
const sizes = (sizeList ?? '').split(',').map(Number).filter((size) => size > 0)

if (!name || sizes.length === 0 || groupArguments.length === 0) {
  console.error('usage: node tools/models/pixel-check.mjs <name> <sizes, e.g. 24,32,48> <label>=<file>[+<file>…] …')
  process.exit(2)
}

// PIXEL_BACKGROUNDS=map shows the backgrounds of the map (OSM land, park, water, road, and the dark map) instead.
const BACKGROUNDS =
  process.env.PIXEL_BACKGROUNDS === 'map'
    ? [
        ['map land #f2efe9', '#f2efe9', '#3a3e4a'],
        ['map park #cdebb0', '#cdebb0', '#3a3e4a'],
        ['map water #aad3df', '#aad3df', '#3a3e4a'],
        ['map road #ffffff', '#ffffff', '#3a3e4a'],
        ['dark map #1a1b20', '#1a1b20', '#edeff3'],
      ]
    : [
        ['map land #f2efe9', '#f2efe9', '#3a3e4a'],
        ['white #ffffff', '#ffffff', '#3a3e4a'],
        ['camera grey #7b8090', '#7b8090', '#0c0d11'],
        ['card #1e2026', '#1e2026', '#edeff3'],
        ['app #0c0d11', '#0c0d11', '#edeff3'],
      ]
const ZOOM = 3

const chromePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((candidate) => candidate && existsSync(candidate))

if (!chromePath) {
  console.error('Chrome not found; set CHROME_PATH')
  process.exit(2)
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))

/** A minimal DevTools protocol client over the tab's WebSocket. */
function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const pending = new Map()
    let nextId = 1
    socket.addEventListener('error', () => reject(new Error(`cannot connect to ${url}`)))
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (!message.id || !pending.has(message.id)) return
      const { resolve: done, reject: fail } = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) fail(new Error(message.error.message))
      else done(message.result)
    })
    socket.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const id = nextId++
          socket.send(JSON.stringify({ id, method, params }))
          return new Promise((done, fail) => pending.set(id, { resolve: done, reject: fail }))
        },
        close: () => socket.close(),
      })
    })
  })
}

/** Renders an HTML document of a known size and returns its screenshot as a PNG buffer. */
async function screenshot(html, width, height) {
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json()
  const tab = await connect(target.webSocketDebuggerUrl)
  try {
    await tab.send('Page.enable')
    await tab.send('Runtime.enable')
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const { frameTree } = await tab.send('Page.getFrameTree')
    await tab.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html })
    await tab.send('Runtime.evaluate', {
      expression: 'Promise.all([...document.images].map((image) => image.decode())).then(() => true)',
      awaitPromise: true,
    })
    await sleep(200)
    const { data } = await tab.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width, height, scale: 1 },
      captureBeyondViewport: true,
    })
    return Buffer.from(data, 'base64')
  } finally {
    tab.close()
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => {})
  }
}

const dataUrl = (png) => `data:image/png;base64,${png.toString('base64')}`

async function readPicture(file) {
  const candidates = [path.resolve(root, file), path.join(markersDir, file)]
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error(`no such picture: ${file}`)
  return dataUrl(await readFile(found))
}

const groups = []
for (const argument of groupArguments) {
  const at = argument.indexOf('=')
  if (at < 1) throw new Error(`expected <label>=<file>, got "${argument}"`)
  const pictures = []
  for (const file of argument.slice(at + 1).split('+')) pictures.push(await readPicture(file))
  groups.push({ label: argument.slice(0, at), pictures })
}

// Layout, in pixels: a label column, then one cell per (group, size).
const GAP = 4
const PAD = 14
const CAPTION = 16
const LABEL = 150
const HEADER = 30
const cellWidth = (group, size) => Math.max(44, group.pictures.length * size + (group.pictures.length - 1) * GAP) + 2 * PAD
const rowHeight = Math.max(...sizes) + 2 * PAD + CAPTION
const groupWidth = (group) => sizes.reduce((total, size) => total + cellWidth(group, size), 0)
const width = LABEL + groups.reduce((total, group) => total + groupWidth(group), 0)
const height = HEADER + BACKGROUNDS.length * rowHeight

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;width:${width}px;background:#0c0d11;color:#edeff3;font:11px/1.2 system-ui,sans-serif}
  .head{height:${HEADER}px;display:flex;align-items:center}
  .head div{padding-left:8px;box-sizing:border-box;font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden}
  .row{display:flex;height:${rowHeight}px}
  .name{width:${LABEL}px;padding:8px;box-sizing:border-box}
  .cell{height:${rowHeight}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
  .strip{display:flex;gap:${GAP}px;align-items:center}
  .strip img{display:block}
  .cell span{font-size:10px;opacity:.6;height:${CAPTION - 4}px}
</style></head><body>
<div class="head"><div style="width:${LABEL}px">${name}</div>${groups
  .map((group) => `<div style="width:${groupWidth(group)}px">${group.label}</div>`)
  .join('')}</div>
${BACKGROUNDS.map(
  ([title, background, ink]) => `<div class="row"><div class="name">${title}</div>${groups
    .map((group) =>
      sizes
        .map(
          (size) =>
            `<div class="cell" style="width:${cellWidth(group, size)}px;background:${background};color:${ink}"><div class="strip">${group.pictures
              .map((picture) => `<img src="${picture}" width="${size}" height="${size}">`)
              .join('')}</div><span>${size} px</span></div>`,
        )
        .join(''),
    )
    .join('')}</div>`,
).join('')}
</body></html>`

await mkdir(outDir, { recursive: true })
const profile = await mkdtemp(path.join(os.tmpdir(), 'bf-pixels-chrome-'))
const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

let failed = false
try {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fetch(`http://127.0.0.1:${debugPort}/json/version`)
      break
    } catch {
      if (attempt > 100) throw new Error('Chrome did not open its debugging port')
      await sleep(100)
    }
  }
  const sheet = await screenshot(html, width, height)
  const sheetFile = path.join(outDir, `${name}.png`)
  await writeFile(sheetFile, sheet)
  console.log(`${sheetFile}  (${width} x ${height})`)

  // The same pixels, three times larger: what a phone screen would show, read without a magnifier.
  const zoomHtml = `<!doctype html><html><body style="margin:0;background:#0c0d11"><img src="${dataUrl(sheet)}"
    width="${width * ZOOM}" height="${height * ZOOM}" style="display:block;image-rendering:pixelated"></body></html>`
  const zoomFile = path.join(outDir, `${name}-zoom.png`)
  await writeFile(zoomFile, await screenshot(zoomHtml, width * ZOOM, height * ZOOM))
  console.log(`${zoomFile}  (${width * ZOOM} x ${height * ZOOM})`)
} catch (error) {
  failed = true
  console.error(error instanceof Error ? error.message : error)
} finally {
  chrome.kill()
  await sleep(300)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
process.exit(failed ? 1 : 0)
