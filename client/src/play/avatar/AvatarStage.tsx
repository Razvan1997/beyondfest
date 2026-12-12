import { Component, lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import type { AvatarLook } from '@/play/avatar/avatar'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'

// three.js and the 3D model are loaded only when the editor opens.
const AvatarStage3d = lazy(() => import('@/play/avatar/AvatarStage3d'))

/** Shows the drawn avatar instead when the 3D one cannot be drawn (no WebGL, a lost context, a failed download). */
class DrawnOnError extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/**
 * The big avatar on the editor's stage: the 3D model, with the drawn portrait while it loads and
 * whenever it cannot be shown. The only place where the two meet.
 */
export function AvatarStage({ look }: { look: AvatarLook }) {
  const drawn = <AvatarPortrait className="h-full w-auto max-w-full drop-shadow-[0_18px_22px_rgba(0,0,0,0.45)]" look={look} plain size={320} />
  return (
    <DrawnOnError fallback={drawn}>
      <Suspense fallback={drawn}>
        <AvatarStage3d look={look} />
      </Suspense>
    </DrawnOnError>
  )
}
