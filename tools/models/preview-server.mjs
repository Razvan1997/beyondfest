// A second Vite dev server, only for the model contact sheets:
//   node tools/models/preview-server.mjs      ->  http://127.0.0.1:5199/__models?key=chest_starter
//
// It reuses client/vite.config.ts (aliases, plugins) but has its own port and its own dependency cache,
// so it never touches the team's dev server (5174; 5173 serves the demo build) or its node_modules/.vite cache.
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientDir = path.resolve(here, '../../client')
const port = Number(process.env.MODELS_PREVIEW_PORT ?? 5199)

// Vite is a dependency of the client, not of this folder.
const vite = await import(pathToFileURL(path.join(clientDir, 'node_modules/vite/dist/node/index.js')).href)

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>BeyondFest models</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/play/models/dev/previewEntry.tsx"></script>
  </body>
</html>`

const server = await vite.createServer({
  root: clientDir,
  configFile: path.join(clientDir, 'vite.config.ts'),
  // A second preview server (another port) gets its own cache, so two can run side by side.
  cacheDir: path.join(here, port === 5199 ? 'out/.vite-cache' : `out/.vite-cache-${port}`),
  clearScreen: false,
  server: { host: '127.0.0.1', port, strictPort: true, hmr: { clientPort: port } },
  plugins: [
    {
      name: 'models-preview-page',
      configureServer(devServer) {
        devServer.middlewares.use('/__models', (request, response, next) => {
          devServer
            .transformIndexHtml(request.originalUrl ?? '/__models', page)
            .then((html) => {
              response.setHeader('Content-Type', 'text/html')
              response.end(html)
            })
            .catch(next)
        })
      },
    },
  ],
})

await server.listen()
console.log(`models preview: http://127.0.0.1:${port}/__models?key=chest_starter`)
