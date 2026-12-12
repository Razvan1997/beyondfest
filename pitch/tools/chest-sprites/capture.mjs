// Captures the chest sprites from the page served by serve.mjs into the film's media folder.
//   node pitch/tools/chest-sprites/capture.mjs <out-dir>
// One 1024x1024 transparent PNG per lid angle: lid-000.png, lid-004.png, … (degrees).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const out = process.argv[2]
if (!out) throw new Error('usage: capture.mjs <out-dir>')
mkdirSync(out, { recursive: true })
const puppeteer = createRequire('C:/Users/Razvan/projects/RGScreens-beyondfest/server/package.json')('puppeteer-core')
const ANGLES = [0, 3, 6, 9, 12, 15, 18, 22, 26, 30, 36, 44, 54, 66, 80, 95, 110]
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars'],
  defaultViewport: { width: 1100, height: 1100 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('page error:', e.message))
page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()) })
await page.goto(`http://127.0.0.1:${process.env.CHEST_PORT ?? 5197}/__chest`)
await page.waitForFunction('typeof window.__shot === "function" && document.querySelector("canvas")', { timeout: 60000 })
await new Promise((ok) => setTimeout(ok, 800))
for (const a of ANGLES) {
  const data = await page.evaluate((d) => window.__shot(d), a)
  const file = join(out, `lid-${String(a).padStart(3, '0')}.png`)
  writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
  console.log('wrote', file)
}
await browser.close()
