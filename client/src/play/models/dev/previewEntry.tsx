import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import MarkerRenderPage from './MarkerRenderPage'
import ModelPreviewPage from './ModelPreviewPage'

// Stand-alone entry of the model contact sheets, served only by `tools/models/preview-server.mjs`
// (a second dev server, port 5199). The app itself reaches the same page through a dev-only route.
// `?marker=<name>` shows the map marker of a model instead (tools/models/markers.mjs).
document.body.style.margin = '0'
document.body.style.background = '#0c0d11'
const marker = new URLSearchParams(window.location.search).has('marker')
// StrictMode like the app itself (main.tsx), so the sheets also exercise the double mount of development.
createRoot(document.getElementById('root')!).render(
  <StrictMode>{marker ? <MarkerRenderPage /> : <ModelPreviewPage />}</StrictMode>,
)
