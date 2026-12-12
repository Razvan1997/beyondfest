import type { AvatarLook } from '@/play/avatar/avatar'
import { AvatarPortrait } from '@/play/avatar/AvatarPortrait'

/**
 * The big avatar on the editor's stage. This is the one place where the drawn portrait is swapped
 * for the 3D model (`client/src/play/models/avatar/AvatarModel`) once that model exists: the model
 * goes in a lazy-loaded canvas, and this drawing stays as what is shown while it loads and when
 * WebGL is not available.
 */
export function AvatarStage({ look }: { look: AvatarLook }) {
  return <AvatarPortrait className="h-full w-auto max-w-full drop-shadow-[0_18px_22px_rgba(0,0,0,0.45)]" look={look} plain size={320} />
}
