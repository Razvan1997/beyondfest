// A private Vite DEV server of the participant app, only for the film's captures in the app's AR state (the dev XR
// emulator, `?xr-emulate`, exists only in development). Its own port and its own dependency cache in this folder; the
// API goes to the film's capture instance (BF_API), never to the team's servers.
//   BF_API=http://localhost:5191 node pitch/tools/play-dev/serve.mjs
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientDir = path.resolve(here, '../../../client')
const port = Number(process.env.PLAY_DEV_PORT ?? 5186)
process.env.BF_WEB_PORT = String(port)
process.env.BF_API = process.env.BF_API ?? 'http://localhost:5191'
const vite = await import(pathToFileURL(path.join(clientDir, 'node_modules/vite/dist/node/index.js')).href)
const server = await vite.createServer({
  root: clientDir,
  configFile: path.join(clientDir, 'vite.config.ts'),
  cacheDir: path.join(here, '.vite-cache'),
  clearScreen: false,
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
})
await server.listen()
console.log(`play dev: http://127.0.0.1:${port}/play`)
