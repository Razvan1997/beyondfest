// Shows the icons of the prizes next to each other at the sizes the app uses them, at real pixels:
//   node tools/models/items-check.mjs                      -> voucher tshirt cap wristband drink
//   node tools/models/items-check.mjs voucher token cap    -> only these
// Reads client/public/models/markers/<name>.png (written by markers.mjs) and writes, in tools/models/out:
//   items-check.png          every size (32, 48, 56, 64, 72 px) on two light and two dark backgrounds, 1:1
//   items-check-<size>.png   the same pixels of one size, enlarged without smoothing
// The browser scales the 256 px files down exactly as it does in the app (an <img> with width and height).
// Headless Chrome through the DevTools protocol, no npm packages; the preview server is not needed.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const markersDir = path.resolve(here, '../../client/public/models/markers')
const outDir = path.join(here, 'out')
const debugPort = Number(process.env.MODELS_CHROME_PORT ?? 9335)
const names = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['voucher', 'tshirt', 'cap', 'wristband', 'drink']

/** Icon size in CSS pixels -> how many times its block is enlarged in items-check-<size>.png. */
const SIZES = [
  [32, 4],
  [48, 3],
  [56, 3],
  [64, 3],
  [72, 3],
]
const BACKGROUNDS = [
  ['light #f2efe9', '#f2efe9'],
  ['white #ffffff', '#ffffff'],
  ['card #2a2d36', '#2a2d36'],
  ['dark #1a1b20', '#1a1b20'],
]
const GAP = 6
const PAD = 10
const LABEL = 110
const HEADER = 26
const BLOCK_GAP = 14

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

const missing = names.filter((name) => !existsSync(path.join(markersDir, `${name}.png`)))
if (missing.length > 0) {
  console.error(`no marker file for: ${missing.join(', ')} (run markers.mjs first)`)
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
      if (message.id && pending.has(message.id)) {
        const { resolve: done, reject: fail } = pending.get(message.id)
        pending.delete(message.id)
        if (message.error) fail(new Error(message.error.message))
        else done(message.result)
      }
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

/** Draws a page of the given size from HTML and returns its screenshot as a PNG buffer. */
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

// Where everything sits on the 1:1 sheet: one block per size, side by side; in a block, one row per background.
const blocks = []
let cursor = LABEL
for (const [size, zoom] of SIZES) {
  const width = names.length * size + (names.length - 1) * GAP + 2 * PAD
  const rowHeight = size + 2 * PAD
  blocks.push({ size, zoom, x: cursor, y: HEADER, width, rowHeight, height: BACKGROUNDS.length * rowHeight })
  cursor += width + BLOCK_GAP
}
const sheetWidth = cursor - BLOCK_GAP
const sheetHeight = HEADER + Math.max(...blocks.map((block) => block.height))

await mkdir(outDir, { recursive: true })
const images = []
for (const name of names) {
  images.push(`data:image/png;base64,${(await readFile(path.join(markersDir, `${name}.png`))).toString('base64')}`)
}

const sheetHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;width:${sheetWidth}px;height:${sheetHeight}px;background:#0c0d11;color:#edeff3;font:12px/1.2 system-ui,sans-serif;position:relative;overflow:hidden}
  .abs{position:absolute}
  .row{position:absolute;display:flex;align-items:center;gap:${GAP}px;padding:0 ${PAD}px;box-sizing:border-box}
  img{display:block}
</style></head><body>
  <div class="abs" style="left:8px;bottom:8px;width:${LABEL - 16}px;opacity:.7">left to right: ${names.join(', ')}</div>
  ${BACKGROUNDS.map(([title], row) => `<div class="abs" style="left:8px;top:${HEADER + row * blocks[0].rowHeight + 12}px;opacity:.7">${title}</div>`).join('')}
  ${blocks
    .map(
      (block) =>
        `<div class="abs" style="left:${block.x + PAD}px;top:6px;font-weight:600">${block.size} px</div>` +
        BACKGROUNDS.map(
          ([, background], row) =>
            `<div class="row" style="left:${block.x}px;top:${block.y + row * block.rowHeight}px;width:${block.width}px;height:${block.rowHeight}px;background:${background}">${images
              .map((url) => `<img src="${url}" width="${block.size}" height="${block.size}">`)
              .join('')}</div>`,
        ).join(''),
    )
    .join('')}
</body></html>`

const profile = await mkdtemp(path.join(os.tmpdir(), 'bf-items-chrome-'))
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

  const sheet = await screenshot(sheetHtml, sheetWidth, sheetHeight)
  const sheetFile = path.join(outDir, 'items-check.png')
  await writeFile(sheetFile, sheet)
  console.log(`${names.join(', ')}\n1:1 -> ${sheetFile} (${sheetWidth} x ${sheetHeight})`)

  // The same pixels, enlarged: a crop of the 1:1 sheet per size, scaled without smoothing.
  const sheetUrl = `data:image/png;base64,${sheet.toString('base64')}`
  for (const block of blocks) {
    const width = block.width * block.zoom
    const height = block.height * block.zoom
    const html = `<!doctype html><html><body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;background:#000">
      <img src="${sheetUrl}" style="display:block;image-rendering:pixelated;width:${sheetWidth * block.zoom}px;height:${sheetHeight * block.zoom}px;margin-left:${-block.x * block.zoom}px;margin-top:${-block.y * block.zoom}px">
    </body></html>`
    const file = path.join(outDir, `items-check-${block.size}.png`)
    await writeFile(file, await screenshot(html, width, height))
    console.log(`${block.size} px x${block.zoom} -> ${file} (${width} x ${height})`)
  }
} catch (error) {
  failed = true
  console.error(error instanceof Error ? error.message : error)
} finally {
  chrome.kill()
  await sleep(300)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
process.exit(failed ? 1 : 0)
