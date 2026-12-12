import type { components } from '@/api/schema'

export type Zone = components['schemas']['ZoneView']
export type ZoneKind = components['schemas']['ZoneKind']
export type World = components['schemas']['WorldResponse']

/** How a zone kind is named in the interface. */
export const zoneKindLabel: Record<ZoneKind, string> = {
  Authorized: 'Autorizată',
  Stage: 'Scenă',
  Forbidden: 'Neautorizată',
}
