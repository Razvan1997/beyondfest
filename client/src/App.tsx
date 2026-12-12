import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import AdminHome from '@/admin/AdminHome'
import PlayHome from '@/play/PlayHome'
import Home from '@/shared/Home'

// The AR page pulls in three.js, so it is loaded only when opened.
const ArTestPage = lazy(() => import('@/play/ArTestPage'))

export default function App() {
  return (
    <Suspense fallback={<div className="p-6 text-muted-foreground">Se încarcă…</div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/admin" element={<AdminHome />} />
        <Route path="/play" element={<PlayHome />} />
        <Route path="/play/ar-test" element={<ArTestPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </Suspense>
  )
}
