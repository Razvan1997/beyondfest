// Real PARTICIPANT captures (/play) for the film, from a SEPARATE capture instance (never 5080 or the demo 5173):
//   node pitch/tools/play-capture/capture.mjs <base-url> <out-dir> <step...>
// 390x844 at deviceScaleFactor 3 (1170x2532 PNGs), an Android phone. Every action is a real request to the capture
// instance; nothing on screen is edited. Steps run in order in one session; `buttons` dumps what can be pressed.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const [base, out, ...steps] = process.argv.slice(2)
if (!base || !out) throw new Error('usage: capture.mjs <base-url> <out-dir> <step...>')
mkdirSync(out, { recursive: true })
const puppeteer = createRequire('C:/Users/Razvan/projects/RGScreens-beyondfest/server/package.json')('puppeteer-core')
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  userDataDir: process.env.PLAY_PROFILE ?? 'C:/Users/Razvan/AppData/Local/Temp/claude/s/275498804083/scratchpad/bf-film/play-profile',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars', '--lang=ro-RO',
    '--use-fake-ui-for-media-stream', ...(process.env.FAKE_CAM ? [`--use-file-for-fake-video-capture=${process.env.FAKE_CAM}`, '--use-fake-device-for-media-stream'] : [])],
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
})
const ctx = browser.defaultBrowserContext()
await ctx.overridePermissions(base, ['geolocation', 'camera'])
const page = await browser.newPage()
await page.setUserAgent('Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36')
page.on('pageerror', (e) => console.log('page error:', e.message))

async function clickText(text, sel = 'button, a, [role="button"], [role="tab"]') {
  const ok = await page.evaluate((t, s) => {
    const els = [...document.querySelectorAll(s)].filter((e) => !e.disabled && e.getBoundingClientRect().width > 0)
    const el = els.find((e) => (e.getAttribute('aria-label') ?? '').includes(t)) ?? els.find((e) => (e.textContent ?? '').includes(t))
    if (!el) return false
    el.click()
    return true
  }, text, sel)
  if (!ok) throw new Error(`nothing to press with "${text}"`)
}

for (const step of steps) {
  const [cmd, ...rest] = step.split(':')
  const arg = rest.join(':')
  console.log('step', step)
  if (cmd === 'geo') { const [lat, lng] = arg.split(',').map(Number); await page.setGeolocation({ latitude: lat, longitude: lng, accuracy: 4 }) }
  else if (cmd === 'goto') await page.goto(`${base}${arg}`, { waitUntil: 'networkidle2' })
  else if (cmd === 'join') {
    await page.waitForSelector('input', { timeout: 20000 })
    const inputs = await page.$$('input')
    await inputs[0].click({ clickCount: 3 }); await inputs[0].type('BF-DEMO')
    await inputs[1].click({ clickCount: 3 }); await inputs[1].type(arg)
    await clickText('Intr', 'button[type="submit"]').catch(() => page.keyboard.press('Enter'))
    await sleep(3000)
  }
  else if (cmd === 'click') await clickText(arg)
  else if (cmd === 'tap') { const [x, y] = arg.split(',').map(Number); await page.touchscreen.tap(x, y) }
  else if (cmd === 'wait') await sleep(Number(arg))
  else if (cmd === 'shot') { await page.screenshot({ path: join(out, `${arg}.png`) }); console.log('shot', arg) }
  // a transparent capture (the AR session's passthrough is left out, the film composes its own scene under it)
  else if (cmd === 'shotT') { await page.screenshot({ path: join(out, `${arg}.png`), omitBackground: true }); console.log('shotT', arg) }
  else if (cmd === 'eval') console.log(await page.evaluate(arg))
  else if (cmd === 'buttons') {
    const list = await page.evaluate(() => [...document.querySelectorAll('button, a, [role="button"], [role="tab"]')]
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => { const b = e.getBoundingClientRect(); return `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)} [${e.getAttribute('aria-label') ?? ''}] ${(e.textContent ?? '').trim().slice(0, 50)}` }))
    console.log(list.join('\n'))
  }
}
await browser.close()
