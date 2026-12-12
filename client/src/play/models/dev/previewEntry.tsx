import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import AvatarSheetPage from './AvatarSheetPage'
import LightBeamSheetPage from './LightBeamSheetPage'
import MapFigureSheetPage from './MapFigureSheetPage'
import MarkerRenderPage from './MarkerRenderPage'
import ModelPreviewPage from './ModelPreviewPage'
import PortraitSheetPage from './PortraitSheetPage'
import RewardSheetPage from './RewardSheetPage'

// Stand-alone entry of the model contact sheets, served only by `tools/models/preview-server.mjs`
// (a second dev server, port 5199). The app itself reaches the same page through a dev-only route.
// `?marker=<name>` shows the map marker of a model instead (tools/models/markers.mjs);
// `?key=avatar` and `?key=avatar-small` show the sheets of the player's avatar,
// `?key=avatar-portrait` the portraits made by renderAvatarPortrait and the checks on it,
// `?key=avatar-map-figure` the player's figure for the map made by renderAvatarMapFigure, and its checks.
document.body.style.margin = '0'
document.body.style.background = '#0c0d11'
const query = new URLSearchParams(window.location.search)
const page = query.has('marker') ? (
  <MarkerRenderPage />
) : query.get('key') === 'avatar-portrait' ? (
  <PortraitSheetPage />
) : query.get('key') === 'avatar-map-figure' ? (
  <MapFigureSheetPage />
) : (query.get('key') ?? '').startsWith('avatar') ? (
  <AvatarSheetPage />
) : query.get('key') === 'light-beam' ? (
  // The light beam over the chest, the tokens and a character, composited over a camera-like picture.
  <LightBeamSheetPage />
) : query.get('key') === 'reward-items' ? (
  // The prizes (RewardItem.tsx), each as the reward of an open chest, with the room around it measured.
  <RewardSheetPage />
) : (
  <ModelPreviewPage />
)
// StrictMode like the app itself (main.tsx), so the sheets also exercise the double mount of development.
createRoot(document.getElementById('root')!).render(
  <StrictMode>{page}</StrictMode>,
)
