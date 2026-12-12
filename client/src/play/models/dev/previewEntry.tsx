import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import ModelPreviewPage from './ModelPreviewPage'

// Stand-alone entry of the model contact sheets, served only by `tools/models/preview-server.mjs`
// (a second dev server, port 5199). The app itself reaches the same page through a dev-only route.
document.body.style.margin = '0'
document.body.style.background = '#0c0d11'
// StrictMode like the app itself (main.tsx), so the sheets also exercise the double mount of development.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ModelPreviewPage />
  </StrictMode>,
)
