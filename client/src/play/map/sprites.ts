/**
 * Asset keys whose picture could not be loaded in this session, so each missing picture is
 * asked for once and not again by every marker and list row.
 */
export const missingSprites = new Set<string>()

/** The picture of a resource for the map: the same object the camera view shows, drawn small. */
export function spriteUrl(assetKey: string): string {
  return `/models/markers/${encodeURIComponent(assetKey)}.png`
}

/** Objects that have a second picture for "already taken": the chest with its lid up. */
export const takenSprites: Record<string, string> = { chest_starter: 'chest_starter_open' }

/** True when a taken resource has its own picture, so it needs no greying out to be told apart. */
export function hasTakenArt(assetKey: string | undefined): boolean {
  return Boolean(assetKey && takenSprites[assetKey] && !missingSprites.has(takenSprites[assetKey]))
}
