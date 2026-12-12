/**
 * THE CLOCK of «Put the crowd where you want it» (the organizers film): 120 BPM, a beat is 0.5 s = 30 frames at 60 fps,
 * a bar is 4 beats. Every event of the picture and of the score is a beat number here (one source for both).
 */
export const FPS = 60;
export const BEAT = 0.5;
export const TOTAL_BEATS = 56;
export const sec = (b: number): number => b * BEAT;
export const beatsAt = (t: number): number => t / BEAT;
export const DURATION = sec(TOTAL_BEATS);
export const FRAMES = Math.round(DURATION * FPS);
export const frameOf = (b: number): number => Math.round(sec(b) * FPS);

/** b0–5 the hook: the night map tilts into 3D over the packed main stage. */
export const HOOK = { tilt: [0, 5] as const, lights: [0, 2, 4] };
/** b5–14 the empty places: the Discovery Stage (the new artists), the partner stand. */
export const EMPTY = { disc: [5, 7.5] as const, partner: [9.5, 11.5] as const, wide: [11.5, 14] as const };
/** b14–23.5 the organizer's console (real captures) floats over the dimmed map. */
export const CONSOLE = {
  in: 14, draft: 15.25, ringPublish: 16.5, published: 17,
  gmIn: 18, ringBadge: 18.75, ringApprove: 20.5, click: 21.25, approved: 21.5, out: 22.5, gone: 23.5,
};
/** b23.5–26 the breath: the camera settles over the empty Discovery Stage; one beat of silence (b25). */
export const BREATH = [23.5, 26] as const;
/** THE DROP: the prizes light up where the organizer put them; the crowd follows. */
export const DROP = 26;
export const FLOW_A = { from: 26.3, spread: 4.2, dur: [3.6, 5.2] as const };
export const PHONE1 = { in: 29.5, out: 33.5, screens: [{ at: 29.5, name: 'p2-mission' }, { at: 31.5, name: 'p6-done' }] };
/** b33.5–41.5 the partners: their stand fills up; the prize they give (a real QR screen). */
export const PARTNER = { pan: [33.5, 35] as const, from: 34.4, spread: 3.4, dur: [3.4, 4.8] as const, fill: [37, 39] as const };
export const PHONE2 = { in: 37, out: 41.5, screens: [{ at: 37, name: 'p11-qr' }] };
/** b41.5–56 the end: the whole map, the logo, the line. */
export const END = { zoom: [41.5, 44.5] as const, logo: 44.5, line: 46, pulses: [48.5, 52.5] };

export interface Word { at: number; out: number; lines: string[]; size?: number }
export const WORDS: Word[] = [
  { at: 0.5, out: 5.25, lines: ['Everyone is at', 'the main stage.'] },
  { at: 6.25, out: 9.5, lines: ['Your new artists', 'play to an empty field.'] },
  { at: 10.25, out: 13.5, lines: ['Your partners’ stands, too.'] },
  { at: 14.25, out: 17.75, lines: ['Put a prize where', 'you want people to go.'] },
  { at: 18.25, out: 22.5, lines: ['Missions on your', 'festival’s theme.'], size: 60 },
  { at: 26.25, out: 33.25, lines: ['Bring the crowd', 'to your new artists.'] },
  { at: 34.25, out: 41.25, lines: ['Your partners’ prizes', 'bring people to their stands.'], size: 70 },
];
