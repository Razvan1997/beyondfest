/**
 * THE SCORE of «Beneficii» — a playful «game» track composed for the film: 128 BPM, F major, a chord a bar
 * (F · C · Dm · Bb), on beat.ts's clock (one source). A coin chime on every unlocked benefit, a whoosh on every colour
 * wipe, an impact on every slammed title, a level-up run into the finale. The synth is the house one of «One tab».
 *   node <repo>/server/node_modules/tsx/dist/cli.mjs producers/music/score.ts <out.wav>
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BENEFITS, BEAT, FINALE, INTRO, PLAY, TOAST_DELAY, TOTAL_BEATS, WIPES, benAt, sec } from '../../beat';
// @ts-ignore -- a plain ES module, no types
import * as S from '../../../2026-10-18-one-tab/producers/music/synth.mjs';

const { Bus, note, notes } = S;
S.reseed(48);
const LEN = sec(TOTAL_BEATS) + 2.5;
const at = (b: number): number => sec(b);

type Chord = { root: string; pad: string[]; arp: string[] };
const CH: Record<string, Chord> = {
  F: { root: 'F2', pad: ['A3', 'C4', 'F4', 'G4'], arp: ['F4', 'A4', 'C5', 'G5', 'A5', 'G5', 'C5', 'A4'] },
  C: { root: 'C2', pad: ['G3', 'C4', 'E4', 'G4'], arp: ['C4', 'E4', 'G4', 'D5', 'E5', 'D5', 'G4', 'E4'] },
  Dm: { root: 'D2', pad: ['A3', 'D4', 'F4', 'A4'], arp: ['D4', 'F4', 'A4', 'E5', 'F5', 'E5', 'A4', 'F4'] },
  Bb: { root: 'Bb1', pad: ['F3', 'Bb3', 'D4', 'F4'], arp: ['Bb3', 'D4', 'F4', 'C5', 'D5', 'C5', 'F4', 'D4'] },
};
const CYCLE = [CH.F!, CH.C!, CH.Dm!, CH.Bb!];
const chordAt = (b: number): Chord => (b >= 56 ? CH.F! : CYCLE[Math.floor(b / 4) % 4]!);

const drums = new Bus(LEN), bassBus = new Bus(LEN), pads = new Bus(LEN), keys = new Bus(LEN), fx = new Bus(LEN);
const kicks: number[] = [];
const bell = (b: number, n: string, g = 0.14, p = 0) => S.bell(keys, at(b), note(n), { gain: g, pan: p });

function groove(a: number, b: number, o: { four?: boolean; hats?: number; shaker?: number; kick?: number; clap?: number } = {}): void {
  for (let x = Math.ceil(a - 1e-6); x < b - 1e-6; x++) {
    const inBar = ((x % 4) + 4) % 4;
    if (o.four || inBar === 0 || inBar === 2) { S.kick(drums, at(x), { gain: o.kick ?? 0.8 }); kicks.push(at(x)); }
    if ((inBar === 1 || inBar === 3) && (o.clap ?? 0) > 0) S.clap(drums, at(x), { gain: o.clap! });
    if ((o.hats ?? 0) > 0) S.hat(drums, at(x + 0.5), { gain: o.hats!, decay: 0.045 });
    if ((o.shaker ?? 0) > 0) for (let k = 0; k < 4; k++) S.shaker(drums, at(x + k / 4) + (k % 2 ? 0.01 : 0), { gain: o.shaker! * (k === 2 ? 1.5 : 1) });
  }
}
groove(0, PLAY.at, { kick: 0.7, clap: 0.38, hats: 0.26 });
groove(PLAY.at, FINALE.at, { four: true, kick: 0.82, clap: 0.44, hats: 0.36, shaker: 0.09 });
groove(FINALE.at, 56, { four: true, kick: 0.86, clap: 0.48, hats: 0.4, shaker: 0.11 });

// a bouncy octave bass
for (let x = PLAY.at; x < 56 - 1e-6; x += 0.5) {
  const r = note(chordAt(x).root);
  const k = Math.round((x - PLAY.at) / 0.5);
  S.sub(bassBus, at(x), 0.2, r + 12, { gain: 0.36 });
  S.bass(bassBus, at(x), 0.18, r + 24 + (k % 2 ? 12 : 0), { gain: 0.2, cutoff: 420, env: 2200 });
}
// pads and a plucky arp
for (let bar = 0; bar < TOTAL_BEATS / 4; bar++) {
  const b = bar * 4;
  const last = b === 56;
  S.supersaw(pads, at(b), (last ? 4 + 3 : 4) * BEAT - 0.03, notes(chordAt(b).pad), { gain: b < PLAY.at ? 0.3 : 0.36, attack: b === 0 ? 0.3 : 0.05, release: last ? 2.4 : 0.25, cutoff: b < PLAY.at ? 1800 : 4200 });
}
for (let x = PLAY.at; x < 56 - 1e-6; x += 0.25) {
  const k = Math.round((x - PLAY.at) / 0.25);
  S.pluck(keys, at(x) + (k % 2 ? 0.01 : 0), note(chordAt(x).arp[k % 8]!), { gain: 0.11 * (k % 4 === 0 ? 1 : 0.7), decay: 0.12, pan: k % 2 ? 0.35 : -0.35 });
}
// the hook: a playful two-bar riff over the intro
['C5', 'A4', 'C5', 'F5', 'E5', 'C5', 'D5', 'C5'].forEach((n, i) => S.pluck(keys, at(i * 0.5 + 0.25), note(n), { gain: 0.17, decay: 0.22, pan: 0 }));

// events
S.impact(fx, at(0), { gain: 0.4, decay: 1.4 });
S.stab(keys, at(INTRO.title), notes(['F4', 'A4', 'C5']), { gain: 0.3 });
S.impact(fx, at(INTRO.stamp), { gain: 0.42, decay: 0.7 });
S.bwomp(fx, at(INTRO.stamp), { gain: 0.16, from: note('F3'), drop: -12, dur: 0.4 });
[INTRO.whip1, INTRO.whip2].forEach((b) => S.whoosh(fx, at(b) - 0.04, 0.32, { gain: 0.3, lo: 400, hi: 7000 }));
[INTRO.gol1, INTRO.gol2].forEach((b) => S.bwomp(fx, at(b), { gain: 0.14, from: note('C4'), drop: -7, dur: 0.35 }));
WIPES.forEach((w) => S.whoosh(fx, at(w) - 0.2, 0.42, { gain: 0.26, lo: 600, hi: 9000 }));
S.stab(keys, at(PLAY.title), notes(['C5', 'E5', 'G5']), { gain: 0.3 });
S.snap(fx, at(PLAY.ring), { gain: 0.14 });
S.snap(fx, at(PLAY.published), { gain: 0.2 }); bell(PLAY.published, 'C7', 0.08);
BENEFITS.forEach((_, i) => {
  const b = benAt(i);
  S.impact(fx, at(b + 0.05), { gain: 0.3, decay: 0.5 });
  // the coin chime of an unlocked achievement
  const c = b + TOAST_DELAY;
  bell(c, 'B5', 0.16, -0.2); bell(c + 0.17, 'E6', 0.2, 0.2);
  S.bell(keys, at(c + 0.17), note('E7'), { gain: 0.05, decay: 0.3, index: 2 });
});
S.bwomp(fx, at(benAt(0) + 0.5), { gain: 0.2, from: note('G3'), drop: -12, dur: 0.3 }); // the chest lands
[0.5, 1.0, 1.5].forEach((d) => S.snap(fx, at(benAt(2) + d), { gain: 0.14 })); // stickers
for (let k = 0; k < 18; k++) bell(benAt(5) + 0.35 + k * 0.24 + 1.15, ['C7', 'E7', 'G7'][k % 3]!, 0.035, ((k % 3) - 1) * 0.5); // items reach the bar
// level-up run into the finale
['F5', 'A5', 'C6', 'F6'].forEach((n, i) => bell(FINALE.at - 1 + i * 0.25, n, 0.1, (i - 1.5) * 0.3));
S.riser(fx, at(FINALE.at - 4), at(4) - 0.05, { gain: 0.16, from: 1200, to: 12000 });
S.impact(fx, at(FINALE.at), { gain: 0.7, decay: 1.6 });
['F5', 'A5', 'C6', 'E6', 'F6'].forEach((n, i) => bell(FINALE.at + 0.7 + i * 0.06, n, 0.12, (i - 2) * 0.25));
[0, 0.5, 1].forEach((d, i) => bell(FINALE.chips + d, ['C6', 'E6', 'G6'][i]!, 0.12));
for (let k = 0; k < 30; k++) S.bell(keys, at(FINALE.rain + 0.1 + k * 0.2), note(['C7', 'E7', 'F7', 'G7', 'A7'][k % 5]!), { gain: 0.03, pan: ((k % 3) - 1) * 0.6, decay: 0.2, index: 2 });
['F5', 'A5', 'C6', 'E6'].forEach((n, i) => bell(FINALE.logo + i * 0.08, n, 0.13, (i - 1.5) * 0.3));
S.kick(drums, at(FINALE.line2), { gain: 0.8 }); S.impact(fx, at(FINALE.line2), { gain: 0.5, decay: 2.0 });
['F5', 'C6', 'G6', 'A6', 'C7'].forEach((n, i) => bell(FINALE.line2 + i * 0.05, n, 0.14, (i - 2) * 0.25));
S.sub(bassBus, at(FINALE.line2), at(TOTAL_BEATS) - at(FINALE.line2) + 1, note('F1') + 12, { gain: 0.2 });

S.duck(bassBus, kicks, { depth: 0.85, release: 0.13 });
S.duck(pads, kicks, { depth: 0.45, release: 0.2 });
S.duck(keys, kicks, { depth: 0.2, release: 0.16 });
const sends = new Bus(LEN);
S.delay(keys, sends, { time: BEAT * 0.75, feedback: 0.28, mix: 0.14 });
S.reverb(keys, sends, { decay: 2.2, mix: 0.2 });
S.reverb(pads, sends, { decay: 2.6, mix: 0.16 });
S.reverb(drums, sends, { decay: 1.0, mix: 0.05, size: 0.6 });
S.reverb(fx, sends, { decay: 2.6, mix: 0.22 });
const master = new Bus(LEN);
master.mix(drums, 0.95).mix(bassBus, 1).mix(pads, 1.0).mix(keys, 1.1).mix(fx, 1).mix(sends, 1);
S.eq(master, 'low', 90, 1.0, 0.7);
S.eq(master, 'high', 8000, 3, 0.7);
S.filter(master, 'hp', 28, 0.7);
S.width(master, 1.1);
const end = at(TOTAL_BEATS);
master.automate((t: number) => (t < end - 0.8 ? 1 : t > end ? 0 : 1 - ((t - (end - 0.8)) / 0.8) ** 1.5));
const peak = master.peak();
for (let i = 0; i < master.n; i++) { master.L[i] *= 0.9 / peak; master.R[i] *= 0.9 / peak; }
S.saturate(master, 1.05);
const out = resolve(process.argv[2] ?? 'score.wav');
writeFileSync(out, S.wav(master));
console.log(`score: ${(master.n / S.SR).toFixed(2)} s (film ${end.toFixed(3)} s), peak before norm ${peak.toFixed(2)} → ${out}`);
