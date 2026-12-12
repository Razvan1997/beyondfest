// Renders the map markers of the AR models with headless Chrome (DevTools protocol, no npm packages):
//   node tools/models/markers.mjs                         -> every marker
//   node tools/models/markers.mjs chest_starter npc_dj    -> only these
// Writes client/public/models/markers/<name>.png (256 x 256, transparent background), measures the alpha
// channel of every file it wrote, and draws tools/models/out/markers-check.png: each marker at 48, 64 and
// 128 px on map-like light backgrounds and on a dark one. Needs the preview server (preview-server.mjs).
// What a marker shows is defined in client/src/play/models/dev/MarkerRenderPage.tsx. A name without a
// real model is an error there and no file is written for it: the map then falls back to its own icon.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const here = path.dirname(fileURLToPath(import.meta.url))
const markersDir = path.resolve(here, '../../client/public/models/markers')
const outDir = path.join(here, 'out')
const base = process.env.MODELS_PREVIEW_URL ?? 'http://127.0.0.1:5199/__models'
const debugPort = Number(process.env.MODELS_CHROME_PORT ?? 9334)
const ALL = ['chest_starter', 'coin_bundle', 'npc_dj', 'npc_explorer', 'npc_barista', 'chest_rare', 'chest_starter_open', 'stage', 'sponsor_stand', 'prize_stand', 'announcement', 'token', 'voucher', 'tshirt', 'cap', 'wristband', 'drink']
const names = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ALL
const SIZE = 256
const BUDGET_KB = 40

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
    const messages = []
    let nextId = 1
    socket.addEventListener('error', () => reject(new Error(`cannot connect to ${url}`)))
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id && pending.has(message.id)) {
        const { resolve: done, reject: fail } = pending.get(message.id)
        pending.delete(message.id)
        if (message.error) fail(new Error(message.error.message))
        else done(message.result)
      } else if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails
        messages.push(`exception: ${details.exception?.description ?? details.text}`)
      }
    })
    socket.addEventListener('open', () => {
      resolve({
        messages,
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

async function openTab() {
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json()
  const tab = await connect(target.webSocketDebuggerUrl)
  await tab.send('Page.enable')
  await tab.send('Runtime.enable')
  return {
    tab,
    async close() {
      tab.close()
      await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => {})
    },
  }
}

/** Asks the marker page for one marker; returns its report (png and objectPng are data URLs). */
async function render(name) {
  const { tab, close } = await openTab()
  try {
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false })
    await tab.send('Page.navigate', { url: `${base}?marker=${encodeURIComponent(name)}` })
    const deadline = Date.now() + 60000
    for (;;) {
      if (Date.now() > deadline) throw new Error(`timeout waiting for the marker "${name}"\n${tab.messages.join('\n')}`)
      await sleep(150)
      const { result } = await tab.send('Runtime.evaluate', {
        expression: 'window.__marker ? JSON.stringify(window.__marker) : ""',
        returnByValue: true,
      })
      if (result.value) return JSON.parse(result.value)
    }
  } finally {
    await close()
  }
}

const fromDataUrl = (dataUrl) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')

/** Decodes an 8-bit RGB or RGBA PNG (what Chrome writes) into RGBA rows. */
function decodePng(data) {
  let offset = 8
  let width = 0
  let height = 0
  let colorType = 0
  const idat = []
  while (offset < data.length) {
    const length = data.readUInt32BE(offset)
    const type = data.toString('ascii', offset + 4, offset + 8)
    const body = data.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      colorType = body[9]
      if (body[8] !== 8 || body[12] !== 0 || ![2, 6].includes(colorType)) throw new Error('unsupported PNG')
    } else if (type === 'IDAT') idat.push(body)
    offset += 12 + length
  }
  const channels = colorType === 6 ? 4 : 3
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const lines = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const out = lines.subarray(y * stride, (y + 1) * stride)
    const previous = y > 0 ? lines.subarray((y - 1) * stride, y * stride) : null
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? out[x - channels] : 0
      const b = previous ? previous[x] : 0
      const c = previous && x >= channels ? previous[x - channels] : 0
      let value = line[x]
      if (filter === 1) value += a
      else if (filter === 2) value += b
      else if (filter === 3) value += (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      out[x] = value & 255
    }
  }
  const alphaAt = (x, y) => (channels === 4 ? lines[(y * width + x) * 4 + 3] : 255)
  return { width, height, channels, alphaAt }
}

/**
 * The alpha channel of a marker, measured on the written file. `object` is the same picture without
 * the shadow: whatever the marker adds outside it is the shadow, and nothing else may be translucent.
 */
function measureAlpha(marker, object) {
  const { width, height, alphaAt } = marker
  const last = width - 1
  const corners = [alphaAt(0, 0), alphaAt(last, 0), alphaAt(0, height - 1), alphaAt(last, height - 1)]
  let borderMax = 0
  for (let index = 0; index < width; index += 1) {
    borderMax = Math.max(borderMax, alphaAt(index, 0), alphaAt(index, height - 1), alphaAt(0, index), alphaAt(last, index))
  }
  const box = { minX: Infinity, minY: Infinity, maxX: -1, maxY: -1 }
  let opaque = 0
  let translucent = 0
  let shadowPixels = 0
  let shadowMax = 0
  let stray = 0
  const nearOpaque = (x, y) => {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const nx = x + dx
        const ny = y + dy
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && object.alphaAt(nx, ny) === 255) return true
      }
    }
    return false
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = alphaAt(x, y)
      const objectAlpha = object.alphaAt(x, y)
      if (objectAlpha === 255) {
        box.minX = Math.min(box.minX, x)
        box.maxX = Math.max(box.maxX, x)
        box.minY = Math.min(box.minY, y)
        box.maxY = Math.max(box.maxY, y)
      }
      if (alpha === 255) opaque += 1
      else if (alpha > 0) translucent += 1
      // Translucent pixels of the object itself must be its anti-aliased edge: next to solid pixels.
      if (objectAlpha > 0 && objectAlpha < 255 && !nearOpaque(x, y)) stray += 1
      if (objectAlpha === 0 && alpha > 0) {
        shadowPixels += 1
        shadowMax = Math.max(shadowMax, alpha)
      }
    }
  }
  const boxWidth = box.maxX - box.minX + 1
  const boxHeight = box.maxY - box.minY + 1
  return {
    corners,
    borderMax,
    opaque,
    translucent,
    stray,
    shadowPixels,
    shadowMax,
    fill: Math.max(boxWidth, boxHeight) / width,
    box: `${boxWidth} x ${boxHeight} px at (${box.minX}, ${box.minY})`,
    offCentre: [(box.minX + box.maxX + 1) / 2 - width / 2, (box.minY + box.maxY + 1) / 2 - height / 2],
  }
}

/** The check sheet: every marker file at 48, 64 and 128 px on map-like backgrounds. */
async function checkSheet(files) {
  const backgrounds = [
    ['map land #f2efe9', '#f2efe9', '#3a3e4a'],
    ['map park #cdebb0', '#cdebb0', '#3a3e4a'],
    ['map road #ffffff', '#ffffff', '#3a3e4a'],
    ['map water #aad3df', '#aad3df', '#3a3e4a'],
    ['dark #1a1b20', '#1a1b20', '#edeff3'],
  ]
  const sizes = [48, 64, 128]
  const images = []
  for (const { name, file } of files) {
    images.push({ name, url: `data:image/png;base64,${(await readFile(file)).toString('base64')}` })
  }
  const cell = 150
  const label = 150
  const width = label + images.length * sizes.length * cell
  const rowHeight = 150
  const header = 54
  const height = header + backgrounds.length * rowHeight
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;width:${width}px;background:#0c0d11;color:#edeff3;font:13px/1.3 system-ui,sans-serif}
    .head{height:${header}px;display:flex;align-items:flex-end}
    .head div{width:${cell * sizes.length}px;padding:0 0 6px 8px;box-sizing:border-box;font-weight:600}
    .head div:first-child{width:${label}px}
    .row{display:flex;height:${rowHeight}px}
    .name{width:${label}px;padding:8px;box-sizing:border-box;background:#0c0d11}
    .cell{width:${cell}px;height:${rowHeight}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
    .cell span{font-size:10px;opacity:.6}
  </style></head><body>
  <div class="head"><div>markers at 48 / 64 / 128 px</div>${images.map((image) => `<div>${image.name}</div>`).join('')}</div>
  ${backgrounds
    .map(
      ([title, background, ink]) => `<div class="row"><div class="name">${title}</div>${images
        .map((image) =>
          sizes
            .map(
              (size) =>
                `<div class="cell" style="background:${background};color:${ink}"><img src="${image.url}" width="${size}" height="${size}"><span>${size} px</span></div>`,
            )
            .join(''),
        )
        .join('')}</div>`,
    )
    .join('')}
  </body></html>`

  const { tab, close } = await openTab()
  try {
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
    const file = path.join(outDir, 'markers-check.png')
    await writeFile(file, Buffer.from(data, 'base64'))
    return file
  } finally {
    await close()
  }
}

await mkdir(markersDir, { recursive: true })
await mkdir(outDir, { recursive: true })
const profile = await mkdtemp(path.join(os.tmpdir(), 'bf-markers-chrome-'))
const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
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

  for (const name of names) {
    const report = await render(name)
    if (report.error || !report.png || !report.objectPng) {
      failed = true
      console.log(`\n${name}: NOT WRITTEN — ${report.error ?? 'the page returned no picture'}`)
      continue
    }
    const file = path.join(markersDir, `${name}.png`)
    const png = fromDataUrl(report.png)
    await writeFile(file, png)
    const marker = decodePng(await readFile(file))
    const alpha = measureAlpha(marker, decodePng(fromDataUrl(report.objectPng)))
    const kiloBytes = png.length / 1000
    const problems = []
    if (marker.width !== SIZE || marker.height !== SIZE || marker.channels !== 4) problems.push('not 256 x 256 RGBA')
    if (alpha.corners.some((value) => value !== 0)) problems.push('a corner is not transparent')
    if (alpha.borderMax !== 0) problems.push(`the border has alpha up to ${alpha.borderMax}`)
    if (alpha.stray !== 0) problems.push(`${alpha.stray} translucent pixels away from the object and its shadow`)
    if (kiloBytes > BUDGET_KB) problems.push(`over ${BUDGET_KB} kB`)
    if (problems.length > 0) failed = true
    console.log(`\n${name} -> ${file}`)
    console.log(`  ${marker.width} x ${marker.height}, ${marker.channels} channels, ${kiloBytes.toFixed(1)} kB`)
    console.log(`  model: ${report.assetKey}, ${report.triangles} tris, ${report.size.join(' x ')} m`)
    console.log(`  object: ${alpha.box}, fills ${(alpha.fill * 100).toFixed(1)}% of the frame, off centre by ${alpha.offCentre.join(', ')} px`)
    console.log(`  alpha: corners ${alpha.corners.join(' ')}, border max ${alpha.borderMax}, opaque ${alpha.opaque} px, translucent ${alpha.translucent} px`)
    console.log(`  shadow: radius ${report.shadowRadius} m (wanted ${report.wantedShadowRadius}), ${alpha.shadowPixels} px outside the object, max alpha ${alpha.shadowMax}`)
    console.log(`  translucent pixels that are neither edge nor shadow: ${alpha.stray}`)
    console.log(problems.length > 0 ? `  PROBLEMS: ${problems.join('; ')}` : '  ok')
  }

  // The sheet shows every marker that exists on disk, in the usual order, not only the ones just rendered.
  const present = ALL.map((name) => ({ name, file: path.join(markersDir, `${name}.png`) })).filter(({ file }) => existsSync(file))
  if (present.length > 0) console.log(`\ncheck sheet -> ${await checkSheet(present)}`)
} catch (error) {
  failed = true
  console.error(error instanceof Error ? error.message : error)
} finally {
  chrome.kill()
  await sleep(300)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
process.exit(failed ? 1 : 0)
