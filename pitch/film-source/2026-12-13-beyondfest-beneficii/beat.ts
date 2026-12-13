/**
 * THE CLOCK of «Beneficii» (the organizer plays his festival): 128 BPM, a beat is 0.46875 s (28.125 frames at 60 fps),
 * a bar is 4 beats; 60 beats = 28.125 s. Every event of the picture and of the score is a beat number here.
 */
export const FPS = 60;
export const BPM = 128;
export const BEAT = 60 / BPM;
export const TOTAL_BEATS = 60;
export const sec = (b: number): number => b * BEAT;
export const beatsAt = (t: number): number => t / BEAT;
export const DURATION = sec(TOTAL_BEATS);
export const FRAMES = Math.round(DURATION * FPS);
export const frameOf = (b: number): number => Math.round(sec(b) * FPS);

/** b0–8: «Festivalul tău.» — the main stage overflows (stamp), the small stage and the partners' zone are empty. */
export const INTRO = { title: 0.25, stamp: 2, whip1: 4, gol1: 4.6, whip2: 6, gol2: 6.6 };
/** b8–12: «Hai să-l jucăm.» — the game HUD, then a short real insert of the console (chest → «Publică»). */
export const PLAY = { at: 8, title: 8.25, hud: 8.5, console: 9, ring: 10.25, published: 10.75, out: 11.4 };
/** b12–48: six benefits, six beats each; the toast (and the coin chime) half a beat after the cut. */
export const BEN0 = 12;
export const BEN_LEN = 6;
export const benAt = (i: number): number => BEN0 + i * BEN_LEN;
export const TOAST_DELAY = 0.5;
export interface Benefit { title: [string, string]; name: string; icon: string }
export const BENEFITS: Benefit[] = [
  { title: ['Scena mică', 'se umple.'], name: 'Promovarea artiștilor mai puțin cunoscuți', icon: 'stage' },
  { title: ['Publicul,', 'unde vrei tu.'], name: 'Distribuirea strategică a publicului pe zone', icon: 'announcement' },
  { title: ['Toată lumea', 'intră în joc.'], name: 'Implicare mai mare a publicului', icon: 'npc_explorer' },
  { title: ['Partenerii', 'câștigă vizitatori.'], name: 'Parteneriate mai valoroase', icon: 'sponsor_stand' },
  { title: ['Cozi mai', 'scurte.'], name: 'Cozi mai mici la activările brandurilor', icon: 'wristband' },
  { title: ['Se consumă', 'mai mult.'], name: 'Consum și vânzări mai mari', icon: 'drink' },
];
/** b48–60: «6/6 · Toată lumea câștigă.», the three winners, the prize rain, the logo, the line. */
export const FINALE = { at: 48, chips: 50.5, out: 52.75, rain: 52, logo: 54, line1: 56, line2: 57 };
/** The colour-block wipes (lime / violet / gold) that hide every hard cut. */
export const WIPES = [PLAY.at, ...BENEFITS.map((_, i) => benAt(i)), FINALE.at];
