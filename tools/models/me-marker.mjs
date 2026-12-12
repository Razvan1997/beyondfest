// Writes the stand-in picture of the player on the map with headless Chrome (DevTools protocol, no npm packages):
//   node tools/models/me-marker.mjs
// -> client/public/models/markers/me.png: exactly what renderAvatarMapFigure(default look of the kit, 256)
//    returns (the bytes of its data URL), for when the device gives no WebGL context to draw the player's own.
// Then it reads the written file back and measures it: 256 x 256 RGBA, transparent corners and borders,
// and where the base stands, compared with the exported AVATAR_MAP_FIGURE_ANCHOR.
// Needs the preview server (preview-server.mjs). The picture is defined in
// client/src/play/models/avatar/mapFigure.ts; the page that hands it over is dev/MapFigureSheetPage.tsx.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const here = path.dirname(fileURLToPath(import.meta.url))
const file = path.resolve(here, '../../client/public/models/markers/me.png')
const base = process.env.MODELS_PREVIEW_URL ?? 'http://127.0.0.1:5199/__models'
const debugPort = Number(process.env.MODELS_CHROME_PORT ?? 9334)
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

/** Asks the sheet page for the picture; returns { png, anchor, footprint, elevation }. */
async function render() {
  const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json()
  const tab = await connect(target.webSocketDebuggerUrl)
  try {
    await tab.send('Page.enable')
    await tab.send('Runtime.enable')
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false })
    await tab.send('Page.navigate', { url: `${base}?key=avatar-map-figure&export=me` })
    const deadline = Date.now() + 60000
    for (;;) {
      if (Date.now() > deadline) throw new Error(`timeout waiting for the picture\n${tab.messages.join('\n')}`)
      await sleep(150)
      const { result } = await tab.send('Runtime.evaluate', {
        expression:
          'window.__mapFigureMe ? JSON.stringify(window.__mapFigureMe) : window.__sheet && window.__sheet.error ? JSON.stringify({ error: window.__sheet.error }) : ""',
        returnByValue: true,
      })
      if (result.value) return JSON.parse(result.value)
    }
  } finally {
    tab.close()
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => {})
  }
}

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

/** The alpha channel of the written file: its edges, and the box of everything that is not transparent. */
function measureAlpha({ width, height, alphaAt }) {
  const last = width - 1
  const corners = [alphaAt(0, 0), alphaAt(last, 0), alphaAt(0, height - 1), alphaAt(last, height - 1)]
  let borderMax = 0
  for (let index = 0; index < width; index += 1) {
    borderMax = Math.max(borderMax, alphaAt(index, 0), alphaAt(index, height - 1), alphaAt(0, index), alphaAt(last, index))
  }
  const box = { minX: Infinity, minY: Infinity, maxX: -1, maxY: -1 }
  let opaque = 0
  let translucent = 0
  let stray = 0
  const nearOpaque = (x, y) => {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const nx = x + dx
        const ny = y + dy
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && alphaAt(nx, ny) === 255) return true
      }
    }
    return false
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = alphaAt(x, y)
      if (alpha === 0) continue
      box.minX = Math.min(box.minX, x)
      box.maxX = Math.max(box.maxX, x)
      box.minY = Math.min(box.minY, y)
      box.maxY = Math.max(box.maxY, y)
      if (alpha === 255) opaque += 1
      else {
        translucent += 1
        // Translucent pixels must be the anti-aliased edge of the figure: next to solid pixels.
        if (!nearOpaque(x, y)) stray += 1
      }
    }
  }
  return { corners, borderMax, opaque, translucent, stray, box }
}

/**
 * Where the base stands on the written file, without the numbers of the camera's frame: the base is a disc
 * on the ground and the widest thing in the picture, so its widest row passes through its centre, and its
 * front tip is below that centre by its half-width times the sine of the elevation.
 */
function measureAnchor({ width, height, alphaAt }, elevation) {
  const coverage = []
  for (let y = 0; y < height; y += 1) {
    let sum = 0
    for (let x = 0; x < width; x += 1) sum += alphaAt(x, y) / 255
    coverage.push(sum)
  }
  const widest = Math.max(...coverage)
  let widestLow = 0
  for (let y = 0; y < height; y += 1) if (coverage[y] >= widest - 0.75) widestLow = y
  let weighted = 0
  for (let x = 0; x < width; x += 1) weighted += ((x + 0.5) * alphaAt(x, widestLow)) / 255
  const centreX = weighted / coverage[widestLow]
  const column = Math.min(width - 1, Math.max(0, Math.floor(centreX)))
  let tip = widestLow
  for (let y = widestLow; y < height; y += 1) tip += alphaAt(column, y) / 255
  const halfWidth = widest / 2
  return {
    x: centreX / width,
    y: (tip - halfWidth * Math.sin((elevation * Math.PI) / 180)) / height,
    rx: halfWidth / width,
  }
}

await mkdir(path.dirname(file), { recursive: true })
const profile = await mkdtemp(path.join(os.tmpdir(), 'bf-me-chrome-'))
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

  const report = await render()
  if (report.error || !report.png) throw new Error(`NOT WRITTEN: ${report.error ?? 'the page returned no picture'}`)
  const fromFunction = Buffer.from(report.png.slice(report.png.indexOf(',') + 1), 'base64')
  await writeFile(file, fromFunction)

  // Everything below is measured on the file as it is on disk.
  const written = await readFile(file)
  const picture = decodePng(written)
  const alpha = measureAlpha(picture)
  const anchor = measureAnchor(picture, report.elevation)
  const kiloBytes = written.length / 1000
  const offX = (anchor.x - report.anchor.x) * picture.width
  const offY = (anchor.y - report.anchor.y) * picture.height
  const offRx = (anchor.rx - report.footprint.rx) * picture.width
  const problems = []
  if (!written.equals(fromFunction)) problems.push('the file is not the bytes the function returned')
  if (picture.width !== SIZE || picture.height !== SIZE || picture.channels !== 4) problems.push(`not ${SIZE} x ${SIZE} RGBA`)
  if (alpha.corners.some((value) => value !== 0)) problems.push('a corner is not transparent')
  if (alpha.borderMax !== 0) problems.push(`the border has alpha up to ${alpha.borderMax}`)
  if (alpha.stray !== 0) problems.push(`${alpha.stray} translucent pixels away from the figure`)
  if (Math.abs(offX) > 1 || Math.abs(offY) > 1) problems.push('the base is not where the exported anchor says')
  if (kiloBytes > BUDGET_KB) problems.push(`over ${BUDGET_KB} kB`)
  if (problems.length > 0) failed = true

  console.log(`me -> ${file}`)
  console.log(`  ${picture.width} x ${picture.height}, ${picture.channels} channels, ${kiloBytes.toFixed(1)} kB, the same bytes as the data URL of renderAvatarMapFigure(default look, ${SIZE}): ${written.equals(fromFunction)}`)
  console.log(`  alpha: corners ${alpha.corners.join(' ')}, border max ${alpha.borderMax}, opaque ${alpha.opaque} px, translucent ${alpha.translucent} px, away from the figure ${alpha.stray}`)
  console.log(`  figure: columns ${alpha.box.minX}..${alpha.box.maxX}, rows ${alpha.box.minY}..${alpha.box.maxY} (empty: left ${alpha.box.minX}, right ${picture.width - 1 - alpha.box.maxX}, top ${alpha.box.minY}, bottom ${picture.height - 1 - alpha.box.maxY} px)`)
  console.log(`  anchor exported { x: ${report.anchor.x}, y: ${report.anchor.y} }, footprint { rx: ${report.footprint.rx}, ry: ${report.footprint.ry} }, seen from ${report.elevation} degrees`)
  console.log(`  anchor measured on the file { x: ${anchor.x.toFixed(4)}, y: ${anchor.y.toFixed(4)} }, half-width ${anchor.rx.toFixed(4)}: off by ${offX.toFixed(2)} px, ${offY.toFixed(2)} px; half-width off by ${offRx.toFixed(2)} px`)
  console.log(problems.length > 0 ? `  PROBLEMS: ${problems.join('; ')}` : '  ok')
} catch (error) {
  failed = true
  console.error(error instanceof Error ? error.message : error)
} finally {
  chrome.kill()
  await sleep(300)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
process.exit(failed ? 1 : 0)
