import { useState } from 'react'
import { missingSprites, spriteUrl, takenSprites } from '@/play/map/sprites'
import { markerHtml, type ResourceKind } from '@/shared/world'

type SpawnArtProps = {
  assetKey?: string
  kind: ResourceKind
  /** Width and height in CSS pixels. */
  size: number
  /** The participant has already taken it. */
  claimed?: boolean
}

/**
 * What a placed resource looks like: its own picture when there is one, otherwise the drawn
 * icon of its kind. A resource without a picture still shows up, just less specifically.
 */
export function SpawnArt({ assetKey: resourceKey, kind, size, claimed = false }: SpawnArtProps) {
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const takenKey = claimed && resourceKey ? takenSprites[resourceKey] : undefined
  // The "taken" picture when there is one and it loads, otherwise the object's usual picture.
  const assetKey = takenKey && !missingSprites.has(takenKey) && failedKey !== takenKey ? takenKey : resourceKey
  const usable = assetKey && !missingSprites.has(assetKey) && failedKey !== assetKey

  if (!usable) {
    return (
      <span
        aria-hidden
        className="bf-art-fallback"
        dangerouslySetInnerHTML={{ __html: markerHtml(kind, 'Published', false) }}
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <img
      alt=""
      className="bf-art"
      decoding="async"
      draggable={false}
      height={size}
      onError={() => {
        missingSprites.add(assetKey)
        setFailedKey(assetKey)
      }}
      src={spriteUrl(assetKey)}
      width={size}
    />
  )
}
