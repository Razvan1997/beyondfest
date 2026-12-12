import type { LatLng } from '@/shared/world'

/** One reading of where the organizer's phone is, with how far off it may be. */
export type PhoneFix = { position: LatLng; accuracyMeters: number }

type Reason = 'unsupported' | 'insecure' | 'denied' | 'unavailable' | 'timeout'

const reasons: Record<Reason, string> = {
  unsupported: 'Browserul acesta nu poate citi poziția. Deschide consola în Chrome.',
  insecure: 'Poziția se poate citi doar pe o adresă sigură (https). Deschide consola prin adresa publică.',
  denied:
    'Nu avem voie să citim poziția telefonului. Permite locația pentru acest site (lacătul din bara de adrese → Permisiuni) și încearcă din nou.',
  unavailable: 'Telefonul nu își găsește poziția acum. Pornește locația, ieși sub cerul liber și încearcă din nou.',
  timeout: 'Poziția nu a venit în 10 secunde. Încearcă din nou, de preferat sub cerul liber.',
}

/** Why the phone's position could not be read, as a sentence that can be shown as it is. */
export class PhonePositionError extends Error {
  constructor(reason: Reason) {
    super(reasons[reason])
    this.name = 'PhonePositionError'
  }
}

/**
 * Asks the phone where it is, once: precise reading, a fresh one, at most 10 seconds. Nothing is
 * kept here: the caller gets the reading, uses it for the one thing it asked for and drops it.
 */
export function readPhonePosition(): Promise<PhoneFix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new PhonePositionError('unsupported'))
      return
    }
    if (!window.isSecureContext) {
      reject(new PhonePositionError('insecure'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (fix) => resolve({ position: { lat: fix.coords.latitude, lng: fix.coords.longitude }, accuracyMeters: fix.coords.accuracy }),
      (error) => reject(new PhonePositionError(error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable')),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    )
  })
}

/** "±12 m": how far off the phone says its reading may be. */
export function accuracyLabel(accuracyMeters: number): string {
  return `±${Math.max(1, Math.round(accuracyMeters)).toLocaleString('ro-RO')} m`
}

/** From this many metres up the reading is too loose to trust blindly: the organizer is told to look at the map. */
export const LOOSE_ACCURACY_METERS = 25
