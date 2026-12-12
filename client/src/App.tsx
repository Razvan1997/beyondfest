import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import AdminHome from '@/admin/AdminHome'
import PlayHome from '@/play/PlayHome'
import Home from '@/shared/Home'

// The AR page pulls in three.js, so it is loaded only when opened.
const ArTestPage = lazy(() => import('@/play/ArTestPage'))
const ExplorePage = lazy(() => import('@/play/explore/ExplorePage'))
const DuelPage = lazy(() => import('@/play/duel/DuelPage'))

// Development only: contact sheets of the AR models. Not part of the release build.
const ModelPreviewPage = import.meta.env.DEV ? lazy(() => import('@/play/models/dev/ModelPreviewPage')) : null
// Development only: the avatar editor on its own and a sheet of every avatar part.
const AvatarDevPage = import.meta.env.DEV ? lazy(() => import('@/play/avatar/dev/AvatarDevPage')) : null

export default function App() {
  return (
    <Suspense fallback={<div className="p-6 text-muted-foreground">Se încarcă…</div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/admin" element={<AdminHome />} />
        <Route path="/play" element={<PlayHome />} />
        <Route path="/play/ar-test" element={<ArTestPage />} />
        <Route path="/play/explore" element={<ExplorePage />} />
        <Route path="/play/duel" element={<DuelPage />} />
        {ModelPreviewPage && <Route path="/play/dev/models" element={<ModelPreviewPage />} />}
        {AvatarDevPage && <Route path="/play/dev/avatar" element={<AvatarDevPage />} />}
        <Route path="*" element={<Home />} />
      </Routes>
    </Suspense>
  )
}
