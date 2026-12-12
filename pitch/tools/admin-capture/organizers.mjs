// Real organizer-console captures for the organizers film, from MY capture instance (never 5080 / 5173 / 5174):
//   node pitch/tools/admin-capture/organizers.mjs <base-url> <out-dir> [clickX,clickY]
// 1920x1080 at deviceScaleFactor 2. Steps: map -> pick "Cufărul partenerului" in the catalog -> click the map
// inside a zone (CSS px given on the command line, read off map-0.png) -> draft -> "Publică" -> Game Master S1
// (demo badge visible) -> draft validated -> "Aprobă și publică". Writes rects.json (CSS px of what the film points at).
// The organizer password is read from user-secrets, typed, never printed or saved; the login screen is never captured.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const [base, out, at] = process.argv.slice(2)
if (!base || !out) throw new Error('usage: organizers.mjs <base-url> <out-dir> [x,y]')
mkdirSync(out, { recursive: true })
const puppeteer = createRequire('C:/Users/Razvan/projects/RGScreens-beyondfest/server/package.json')('puppeteer-core')

function adminPassword() {
  const list = execFileSync('dotnet', ['user-secrets', 'list', '--project', 'C:/Users/Razvan/projects/BeyondFest/src/BeyondFest.Server'], { encoding: 'utf8' })
  for (const line of list.split(/\r?\n/)) {
    const i = line.indexOf(' = ')
    if (i > 0 && line.slice(0, i) === 'Auth:AdminPassword') return line.slice(i + 3)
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

async function rectOf(name, text, tag = '*') {
  const r = await page.evaluate((t, tg) => {
    const all = [...document.querySelectorAll(tg)].filter((el) => el.textContent && el.textContent.includes(t) && el.getBoundingClientRect().width > 0)
    const el = all.filter((a) => !all.some((b) => b !== a && a.contains(b)))[0]
    if (!el) return null
    const b = el.getBoundingClientRect()
    return { x: b.x, y: b.y, w: b.width, h: b.height }
  }, text, tag)
  if (r) rects[name] = r
  return r
}
async function clickText(text, tag = 'button') {
  const ok = await page.evaluate((t, tg) => {
    const el = [...document.querySelectorAll(tg)].find((e) => e.textContent && e.textContent.includes(t) && !e.disabled && e.getBoundingClientRect().width > 0)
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
const save = () => writeFileSync(join(out, 'rects.json'), JSON.stringify({ viewport: { w: 1920, h: 1080, dpr: 2 }, ...rects }, null, 2))

await page.goto(`${base}/admin`, { waitUntil: 'networkidle2' })
await page.waitForSelector('input[type="password"]', { timeout: 30000 })
await page.type('input[type="password"]', adminPassword())
await page.keyboard.press('Enter')
await page.waitForFunction('!document.querySelector(\'input[type="password"]\')', { timeout: 30000 })
await sleep(6000)
await shot('map-0')
const buttons = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => {
  const r = b.getBoundingClientRect()
  return `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} ${(b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 50)}`
}))
writeFileSync(join(out, 'buttons.txt'), buttons.join('\n'))

if (at) {
  const [x, y] = at.split(',').map(Number)
  await clickText('Cufărul partenerului')
  await sleep(900)
  await rectOf('catalogItem', 'Cufărul partenerului', 'button')
  await page.mouse.move(x, y)
  await sleep(700)
  await shot('place-1-armed')
  await page.mouse.click(x, y)
  await sleep(2500)
  rects.placedAt = { x, y }
  await rectOf('publish', 'Publică', 'button')
  await shot('place-2-draft')
  await clickText('Publică')
  await sleep(3000)
  await shot('place-3-published')
  save()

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
  await clickText('Aprobă și publică')
  await sleep(2500)
  await rectOf('approved', 'Aprobat și publicat', 'span')
  await shot('gm-4-approved')
  save()
}
await browser.close()
