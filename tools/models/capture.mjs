// Captures the contact sheets of the AR models with headless Chrome (DevTools protocol, no npm packages):
//   node tools/models/capture.mjs chest_starter coin_bundle fallback
// Writes tools/models/out/<key>-sheet.png (and <key>-sheet-2.png … for further pages) and prints, per sheet,
// the triangles and the measured size of every cell. Needs the preview server (preview-server.mjs) running.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.join(here, 'out')
const base = process.env.MODELS_PREVIEW_URL ?? 'http://127.0.0.1:5199/__models'
const debugPort = Number(process.env.MODELS_CHROME_PORT ?? 9333)
// An argument is an asset key, or <key>@<cell index> for one cell of the sheet at three times the size.
const keys = process.argv.slice(2)

if (keys.length === 0) {
  console.error('usage: node tools/models/capture.mjs <asset key> [<asset key> …]')
  process.exit(2)
}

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
      } else if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
        const text = message.params.args.map((argument) => argument.value ?? argument.description ?? '').join(' ')
        messages.push(`${message.params.type}: ${text}`)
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

async function capture(argument, page) {
  const [key, focus] = argument.split('@')
  const query = focus === undefined ? '' : '&focus=' + focus
  const target = await (
    await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })
  ).json()
  const tab = await connect(target.webSocketDebuggerUrl)
  try {
    await tab.send('Page.enable')
    await tab.send('Runtime.enable')
    // MODELS_BLOCK=npc_dj.glb makes that file fail to load: the sheet must then show the fallback object.
    if (process.env.MODELS_BLOCK) {
      await tab.send('Network.enable')
      await tab.send('Network.setBlockedURLs', { urls: process.env.MODELS_BLOCK.split(',').map((name) => '*' + name + '*') })
    }
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1700, deviceScaleFactor: 1, mobile: false })
    await tab.send('Page.navigate', { url: `${base}?key=${encodeURIComponent(key)}&page=${page}${query}` })

    const deadline = Date.now() + 90000
    let sheet = null
    while (!sheet) {
      if (Date.now() > deadline) throw new Error(`timeout waiting for the sheet of ${key}\n${tab.messages.join('\n')}`)
      await sleep(150)
      const { result } = await tab.send('Runtime.evaluate', {
        expression: 'window.__sheet ? JSON.stringify(window.__sheet) : ""',
        returnByValue: true,
      })
      if (result.value) sheet = JSON.parse(result.value)
    }
    // Let the header and the cell labels (React state) reach the screen.
    await sleep(250)

    const { data } = await tab.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width: sheet.width, height: sheet.height, scale: 1 },
      captureBeyondViewport: true,
    })
    const name = focus === undefined ? `${key}-sheet${page > 1 ? `-${page}` : ''}` : `${key}-cell-${focus}`
    const file = path.join(outDir, `${name}.png`)
    await writeFile(file, Buffer.from(data, 'base64'))
    return { sheet, file, messages: tab.messages }
  } finally {
    tab.close()
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => {})
  }
}

await mkdir(outDir, { recursive: true })
const profile = await mkdtemp(path.join(os.tmpdir(), 'bf-models-chrome-'))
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

  for (const key of keys) {
    let pages = 1
    for (let page = 1; page <= pages; page += 1) {
      const { sheet, file, messages } = await capture(key, page)
      pages = sheet.pages
      console.log(`\n${key} (page ${page}/${pages}) -> ${file}`)
      if (sheet.error) {
        failed = true
        console.log(`  ERROR: ${sheet.error}`)
      }
      if (!sheet.known) console.log(`  unknown key: rendered as "${sheet.resolvedKey}"`)
      console.log(`  frame delta range: ${sheet.deltaRange.map((value) => value.toFixed(4)).join(' … ')} s`)
      for (const cell of sheet.cells) {
        const opened = cell.opened ? `  onOpened x${cell.opened}` : ''
        console.log(
          `  ${String(cell.triangles).padStart(6)} tris  ${cell.size.join(' x ')} m  minY ${cell.minY}${opened}  | ${cell.label}`,
        )
      }
      for (const note of sheet.notes ?? []) console.log(`  note: ${note}`)
      for (const message of messages) console.log(`  [browser] ${message}`)
    }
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
