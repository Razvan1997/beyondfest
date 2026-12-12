import type { components } from '@/api/schema'

type ClientLogRequest = components['schemas']['ClientLogRequest']

/**
 * Development only: sends a client-side event (an error, an AR session state) to the server log.
 * The demo phone is not attached to the development machine, so this is how its errors are seen.
 * Never carries positions or personal data.
 */
export function reportClientEvent(kind: string, message: string, detail?: string): void {
  if (!import.meta.env.DEV) return

  const body: ClientLogRequest = { kind, message, detail: detail ?? null, url: window.location.pathname }

  void fetch('/api/dev/client-log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': '1' },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {
    // Reporting must never break the page.
  })
}

/** Development only: forwards uncaught errors and rejected promises to the server log. */
export function installClientErrorReporting(): void {
  if (!import.meta.env.DEV) return

  window.addEventListener('error', (event) => {
    reportClientEvent('error', event.message, `${event.filename}:${event.lineno}:${event.colno}`)
  })
  window.addEventListener('unhandledrejection', (event) => {
    reportClientEvent('unhandledrejection', String(event.reason))
  })
}
