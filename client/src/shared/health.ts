import { apiGet } from '@/api/client'
import type { components } from '@/api/schema'

export type Health = components['schemas']['HealthResponse']

/** Asks the server (through the same origin, so through the tunnel too) whether it is up. */
export function fetchHealth(): Promise<Health> {
  return apiGet('/health')
}
