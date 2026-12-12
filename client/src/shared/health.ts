import type { components } from '@/api/schema'

export type Health = components['schemas']['HealthResponse']

/** Asks the server (through the same origin, so through the tunnel too) whether it is up. */
export async function fetchHealth(): Promise<Health> {
  const response = await fetch('/health', { headers: { 'ngrok-skip-browser-warning': '1' } })
  if (!response.ok) {
    throw new Error(`GET /health answered ${response.status}`)
  }
  return (await response.json()) as Health
}
