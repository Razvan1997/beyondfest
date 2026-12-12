// Captures the organizers film's map sprites (entry-map.tsx) into the film's media folder.
//   CHEST_ENTRY=entry-map.tsx node serve.mjs   (then)   node capture-map.mjs <out-dir>
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const out = process.argv[2]
if (!out) throw new Error('usage: capture-map.mjs <out-dir>')
mkdirSync(out, { recursive: true })
const puppeteer = createRequire('C:/Users/Razvan/projects/RGScreens-beyondfest/server/package.json')('puppeteer-core')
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
for (const s of ['stage', 'sponsor_stand', 'prize_stand', 'chest', 'beam']) {
  const data = await page.evaluate((d) => window.__shot(d), s)
  writeFileSync(join(out, `${s}.png`), Buffer.from(data.split(',')[1], 'base64'))
  console.log('wrote', s)
}
await browser.close()
