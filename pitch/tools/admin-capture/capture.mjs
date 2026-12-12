// Real admin captures for the film, from a SEPARATE capture instance (never the team's 5080 or the demo 5173):
//   node pitch/tools/admin-capture/capture.mjs <base-url> <out-dir>
// 1920x1080 at deviceScaleFactor 2 (3840x2160 PNGs) + rects.json (CSS px of the boxes the film points at).
// The organizer password is read from user-secrets at run time, typed into the field and never printed or saved;
// the login screen itself is never captured.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const [base, out] = process.argv.slice(2)
if (!base || !out) throw new Error('usage: capture.mjs <base-url> <out-dir>')
mkdirSync(out, { recursive: true })
const puppeteer = createRequire('C:/Users/Razvan/projects/RGScreens-beyondfest/server/package.json')('puppeteer-core')

function adminPassword() {
  const list = execFileSync('dotnet', ['user-secrets', 'list', '--project', 'C:/Users/Razvan/projects/BeyondFest/src/BeyondFest.Server'], { encoding: 'utf8' })
  for (const line of list.split(/\r?\n/)) {
    const at = line.indexOf(' = ')
    if (at > 0 && line.slice(0, at) === 'Auth:AdminPassword') return line.slice(at + 3)
  }
  throw new Error('Auth:AdminPassword not found in user-secrets')
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--hide-scrollbars', '--lang=ro-RO'],
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 2 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('page error:', e.message))
const rects = {}

async function rectOf(name, xpathText, tag = '*') {
  const r = await page.evaluate((text, tg) => {
    const all = [...document.querySelectorAll(tg)].filter((el) => el.textContent && el.textContent.includes(text) && el.getBoundingClientRect().width > 0)
    // the innermost visible element holding the text
    const el = all.filter((a) => !all.some((b) => b !== a && a.contains(b)))[0]
    if (!el) return null
    const b = el.getBoundingClientRect()
    return { x: b.x, y: b.y, w: b.width, h: b.height }
  }, xpathText, tag)
  if (r) rects[name] = r
  return r
}
async function clickText(text, tag = 'button') {
  const ok = await page.evaluate((t, tg) => {
    const el = [...document.querySelectorAll(tg)].find((e) => e.textContent && e.textContent.includes(t) && !e.disabled)
    if (!el) return false
    el.click()
    return true
  }, text, tag)
  if (!ok) throw new Error(`no ${tag} with "${text}"`)
}
async function shot(name) {
  await page.screenshot({ path: join(out, `${name}.png`) })
  console.log('shot', name)
}

await page.goto(`${base}/admin`, { waitUntil: 'networkidle2' })
await page.waitForSelector('input[type="password"]', { timeout: 30000 })
await page.type('input[type="password"]', adminPassword())
await page.keyboard.press('Enter')
await page.waitForFunction('!document.querySelector(\'input[type="password"]\')', { timeout: 30000 })
await sleep(5000)
await shot('map-before')

await clickText('Game Master')
await sleep(1500)
await rectOf('demoBadge', 'Mod demo — scenarii pregătite', 'span')
await shot('gm-1-empty')

await clickText('Nova Echo')
await sleep(600)
await rectOf('chipS1', 'Nova Echo', 'button')
await rectOf('generate', 'Generează draftul', 'button')
await shot('gm-2-selected')

await clickText('Generează draftul')
await sleep(2500)
await rectOf('approve', 'Aprobă și publică', 'button')
await shot('gm-3-draft')
writeFileSync(join(out, 'rects.json'), JSON.stringify(rects, null, 2))

await clickText('Aprobă și publică')
await sleep(2500)
await rectOf('approved', 'Aprobat și publicat', 'span')
await shot('gm-4-approved')

await clickText('Hartă').catch(async () => { await page.evaluate(() => document.querySelector('nav button')?.click()) })
await sleep(4000)
await shot('map-after')
writeFileSync(join(out, 'rects.json'), JSON.stringify({ viewport: { w: 1920, h: 1080, dpr: 2 }, ...rects }, null, 2))
await browser.close()
