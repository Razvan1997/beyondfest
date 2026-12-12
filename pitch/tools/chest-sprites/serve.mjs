// A Vite dev server for the film's chest sprites only (port 5197). It reuses client/vite.config.ts (aliases,
// plugins) with its own cache and its own port, so it never touches the team's servers. The page /__chest mounts
// pitch/tools/chest-sprites/entry.tsx, which renders the REAL AR chest (client/src/play/models/Chest.tsx).
//   node pitch/tools/chest-sprites/serve.mjs
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientDir = path.resolve(here, '../../../client')
const port = Number(process.env.CHEST_PORT ?? 5197)
const vite = await import(pathToFileURL(path.join(clientDir, 'node_modules/vite/dist/node/index.js')).href)
const entry = '/@fs/' + path.join(here, process.env.CHEST_ENTRY ?? 'entry.tsx').split(path.sep).join('/')
const page = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:transparent"><div id="root"></div><script type="module" src="${entry}"></script></body></html>`

const server = await vite.createServer({
  root: clientDir,
  configFile: path.join(clientDir, 'vite.config.ts'),
  cacheDir: path.join(here, '.vite-cache'),
  clearScreen: false,
  resolve: { dedupe: ['react', 'react-dom', 'three', '@react-three/fiber'] },
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false, fs: { allow: [clientDir, here] } },
  plugins: [
    {
      name: 'chest-page',
      configureServer(dev) {
        dev.middlewares.use('/__chest', (req, res, next) => {
          dev.transformIndexHtml('/__chest', page).then((html) => { res.setHeader('Content-Type', 'text/html'); res.end(html) }).catch(next)
        })
      },
    },
  ],
})
await server.listen()
console.log(`chest sprites: http://127.0.0.1:${port}/__chest`)
