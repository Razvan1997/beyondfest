import { festivalAt, type MapSpawn } from '@/shared/world'
import type { World } from '@/shared/zones'

/**
 * The published world as the maps draw it. Participants only ever receive published resources.
 * A chest whose hour has not come, or whose openings are used up, is marked `closed` and carries
 * the line written under it ("apare la 22:00", "epuizat").
 */
export function toMapSpawns(world: World | undefined): MapSpawn[] {
  if (!world) return []
  return world.spawns.map((spawn) => {
    const closed = spawn.availableFromUtc ? ('notYet' as const) : spawn.exhausted ? ('exhausted' as const) : undefined
    return {
      id: spawn.id,
      kind: spawn.kind,
      name: spawn.name,
      position: spawn.position,
      radiusMeters: spawn.radiusMeters,
      status: 'Published',
      assetKey: spawn.assetKey,
      claimed: spawn.claimedByMe,
      availableFromUtc: spawn.availableFromUtc,
      closed,
      note: spawn.availableFromUtc
        ? `apare ${festivalAt(spawn.availableFromUtc, world.festival.timeZoneId, world.serverUtc)}`
        : spawn.exhausted
          ? 'epuizat'
          : null,
    }
  })
}

/** The name of the zone a published resource stands in. */
export function zoneNameOf(world: World | undefined, spawnId: string): string {
  const zoneId = world?.spawns.find((spawn) => spawn.id === spawnId)?.zoneId
  return world?.zones.find((zone) => zone.id === zoneId)?.name ?? ''
}
