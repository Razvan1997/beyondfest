import type { MapSpawn } from '@/shared/world'
import type { World } from '@/shared/zones'

/** The published world as the maps draw it. Participants only ever receive published resources. */
export function toMapSpawns(world: World | undefined): MapSpawn[] {
  return (world?.spawns ?? []).map((spawn) => ({
    id: spawn.id,
    kind: spawn.kind,
    name: spawn.name,
    position: spawn.position,
    radiusMeters: spawn.radiusMeters,
    status: 'Published',
    assetKey: spawn.assetKey,
    claimed: spawn.claimedByMe,
  }))
}

/** The name of the zone a published resource stands in. */
export function zoneNameOf(world: World | undefined, spawnId: string): string {
  const zoneId = world?.spawns.find((spawn) => spawn.id === spawnId)?.zoneId
  return world?.zones.find((zone) => zone.id === zoneId)?.name ?? ''
}
