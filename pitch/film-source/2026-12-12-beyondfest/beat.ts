/**
 * THE CLOCK of «The forgotten chest» (BeyondFest pitch, 16:9, 1920×1080, 60 fps, 26.00 s): 120 BPM, a beat is exactly
 * 30 frames (0.5 s), 52 beats = 26.00 s = 1,560 frames. Bars start on beats 0, 4, 8 … and every cut lands on the first
 * beat of a bar. The score (producers/music/score.ts) is composed on this grid. This file is the ONLY source of time.
 * Owner, 12 Dec 2026: the festival-goer's point of view only; no phone footage, the phone and AR moments are animated
 * from real app screens and the real 3D models (README.md).
 */
export const FPS = 60;
export const BEAT = 0.5;
export const TOTAL_BEATS = 52;

export const sec = (b: number): number => b * BEAT;
export const beatsAt = (t: number): number => t / BEAT;
export const DURATION = sec(TOTAL_BEATS); // 26.00 s
export const FRAMES = Math.round(DURATION * FPS); // 1560
export const frameOf = (b: number): number => Math.round(sec(b) * FPS);

/** ACT 1 (bar 0): the chest alone at Discovery Stage; the lid lifts like eyelids, it blinks, looks at the far crowd. */
export const HOOK = { eyesOpen: 0.4, blink: 1.6, look: 2.1, sigh: 3.0 } as const;

/** ACT 2 (bars 1–3): the rule of three. Each try ends with a look at the crowd: nobody moves. */
export const TRY = {
  hop: { at: 4, hops: [4, 4.75, 5.5] as readonly number[], look: 6.5 },
  wave: { at: 8, from: 8.25, to: 10.5, bubble: 8.4, look: 10.75 },
  light: { at: 12, open: 12.15, beam: 12.4, flicker: 14.4, off: 14.9, slump: 15.1 },
} as const;

/** ACTS 3–4 (bars 4–5): the phone of a festival-goer (real /play screens). */
export const PHONE_IN = 16;
export const SCREENS: ReadonlyArray<{ at: number; name: string }> = [
  { at: 16, name: 'p1-camera-dj' },
  { at: 20, name: 'p2-mission' },
  { at: 22, name: 'p3-accepted' },
];
/** The camera dives into the phone at the end of bar 5 and comes out in the world. */
export const DIVE = [23.25, 24] as const;

/** ACT 5 (bar 6): the crowd leaves Main Stage and walks to the chest. Beat 27 is the breath (silence). */
export const CROWD = { from: 24, arrive: 27, breath: 27 } as const;

/** ACT 6 (bar 7): the DROP — the lid bursts open, tokens rain. */
export const DROP = 28;
export const RAIN = [28, 31.5] as const;

/** ACTS 7–8 (bars 7.5–9): the phone again: the rewards, the prize code, the leaderboard. */
export const PHONE2_IN = 30;
export const SCREENS2: ReadonlyArray<{ at: number; name: string }> = [
  { at: 30, name: 'p6-done' },
  { at: 32, name: 'p8-open-d' },
  { at: 34, name: 'p11-qr' },
  { at: 36, name: 'p9-leaderboard' },
  { at: 38, name: 'p14-duel' },
];
export const PHONE2_OUT = 39.5;

/** The big words (US English), each on its beat. */
export const WORDS: ReadonlyArray<{ at: number; out: number; lines: readonly string[]; lime?: number }> = [
  { at: 16.25, out: 19.75, lines: ['The festival', 'is now a game.'] },
  { at: 20.25, out: 23.25, lines: ['Quests lead you', 'to stages', 'you’d miss.'] },
  { at: 24.25, out: 27, lines: ['…and everyone', 'follows.'] },
  { at: 28.75, out: 31.75, lines: ['Win tokens.'] },
  { at: 32.25, out: 35.75, lines: ['Trade them for', 'real partner', 'prizes.'] },
  { at: 36.25, out: 39.5, lines: ['Play with', 'everyone.'] },
];

/** ACT 9 (bars 10–12): the punchline: empty, happy, exhausted; the logo, the line, the wink. */
export const END = { in: 40, logo: 41.5, line1: 43, line2: 44.5, wink: 47 } as const;
