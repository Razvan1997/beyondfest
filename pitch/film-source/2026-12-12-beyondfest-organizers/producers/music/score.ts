/**
 * THE SCORE of «Put the crowd where you want it» — composed for the film on its own clock: 120 BPM (a beat is 30
 * frames), D minor, a chord a bar (Dm9 · Bbmaj9 · Fmaj9 · C6/9). Every hit sits on the frame of its picture: the times
 * are beat.ts's (one source). The synth is the house one of «One tab» (imported, not copied).
 *
 *   b0–5     night over the main stage: a sub boom, a dark pad opening, a heartbeat kick on the bar, the stage hits
 *   b5–14    the empty places: a lonely pluck motif, hats only, a low swell per pan
 *   b14–23.5 the console: a steady pulse (four on the floor, soft), a click per ring and per press, a bell on «approved»
 *   b23.5–26 the breath: a riser, then ONE BEAT OF SILENCE (b25) carried by a reverse swell
 *   b26–41.5 THE DROP: impact, full groove, rolling bass, arps; a stab per phone screen; a gold chime when the stand fills
 *   b41.5–56 the end: the groove lets go; the logo's chord, the line lands, the chord rings out
 *
 *   node <repo>/server/node_modules/tsx/dist/cli.mjs producers/music/score.ts <out.wav>
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONSOLE, DROP, EMPTY, END, PARTNER, PHONE1, PHONE2, TOTAL_BEATS, sec } from '../../beat';
// @ts-ignore -- a plain ES module, no types
import * as S from '../../../2026-10-18-one-tab/producers/music/synth.mjs';

const { Bus, note, notes } = S;
S.reseed(26);
const B = 0.5;
const LEN = sec(TOTAL_BEATS) + 2.5;
const at = (b: number): number => sec(b);

type Chord = { root: string; pad: string[]; arp: string[] };
const CH: Record<string, Chord> = {
  Dm9: { root: 'D2', pad: ['F3', 'A3', 'C4', 'E4'], arp: ['D4', 'F4', 'A4', 'C5', 'E5', 'C5', 'A4', 'F4'] },
  Bb9: { root: 'Bb1', pad: ['F3', 'A3', 'C4', 'D4'], arp: ['Bb3', 'D4', 'F4', 'A4', 'C5', 'A4', 'F4', 'D4'] },
  F9: { root: 'F2', pad: ['A3', 'C4', 'E4', 'G4'], arp: ['F4', 'A4', 'C5', 'E5', 'G5', 'E5', 'C5', 'A4'] },
  C69: { root: 'C2', pad: ['G3', 'A3', 'D4', 'E4'], arp: ['C4', 'E4', 'G4', 'A4', 'D5', 'A4', 'G4', 'E4'] },
};
const CYCLE = [CH.Dm9!, CH.Bb9!, CH.F9!, CH.C69!];
const chordAt = (b: number): Chord => (b >= 44 ? (b >= 48 ? CH.Dm9! : CH.F9!) : CYCLE[Math.floor(b / 4) % 4]!);

const drums = new Bus(LEN), bassBus = new Bus(LEN), pads = new Bus(LEN), keys = new Bus(LEN), fx = new Bus(LEN);
const kicks: number[] = [];
const bell = (b: number, n: string, g = 0.14, p = 0) => S.bell(keys, at(b), note(n), { gain: g, pan: p });

/* ── Drums ─────────────────────────────────────────────────────────────────────────────────────── */
function groove(a: number, b: number, o: { four?: boolean; clap?: boolean; hats?: number; shaker?: number; kick?: number } = {}): void {
  for (let x = Math.ceil(a - 1e-6); x < b - 1e-6; x++) {
    const inBar = ((x % 4) + 4) % 4;
    if (o.four || inBar === 0) { S.kick(drums, at(x), { gain: o.kick ?? 0.75 }); kicks.push(at(x)); }
    if (o.clap && (inBar === 1 || inBar === 3)) S.clap(drums, at(x), { gain: 0.42 });
    if ((o.hats ?? 0) > 0) S.hat(drums, at(x + 0.5), { gain: o.hats!, decay: 0.05 });
    if ((o.shaker ?? 0) > 0) for (let k = 0; k < 4; k++) S.shaker(drums, at(x + k / 4) + (k % 2 ? 0.012 : 0), { gain: o.shaker! * (k === 2 ? 1.5 : 1) });
  }
}
groove(0, 5, { kick: 0.55 });
groove(5, 14, { hats: 0.16, kick: 0.5 });
groove(CONSOLE.in, 23.5, { four: true, kick: 0.6, hats: 0.24, shaker: 0.06 });
for (let x = 23.5; x < 25; x += 0.25) S.snare(drums, at(x), { gain: 0.05 + 0.2 * ((x - 23.5) / 1.5), decay: 0.06 });
groove(DROP, 41.5, { four: true, clap: true, kick: 0.85, hats: 0.4, shaker: 0.11 });
groove(41.5, 44, { hats: 0.22, kick: 0.6 });

/* ── Bass ──────────────────────────────────────────────────────────────────────────────────────── */
function bassline(a: number, b: number, gain = 1): void {
  for (let x = a; x < b - 1e-6; x += 0.5) {
    const r = note(chordAt(x).root);
    const off = Math.round((x - a) / 0.5) % 2 === 1; // the off-beat roll
    S.sub(bassBus, at(x), 0.22, r + 12, { gain: (off ? 0.3 : 0.42) * gain });
    S.bass(bassBus, at(x), 0.2, r + 24 + (Math.round((x - a) / 0.5) % 8 === 7 ? 12 : 0), { gain: 0.22 * gain, cutoff: 320, env: 1800 });
  }
}
bassline(CONSOLE.in, 23.5, 0.7);
bassline(DROP, 41.5, 1.1);

/* ── Pads, arps, the lonely motif ──────────────────────────────────────────────────────────────── */
for (let bar = 0; bar < TOTAL_BEATS / 4; bar++) {
  const b = bar * 4;
  if (b === 24) {
    // the breath bar: the pad stops at b25 (the silent beat)
    S.supersaw(pads, at(b), 1 * B - 0.03, notes(chordAt(b).pad), { gain: 0.36, attack: 0.04, release: 0.1, cutoff: 3000 });
    continue;
  }
  const intro = b < 14, drop = b >= DROP - 2 && b < 40, last = b === 52;
  S.supersaw(pads, at(b), (last ? 4 + 4 : 4) * B - 0.03, notes(chordAt(b).pad), {
    gain: drop ? 0.48 : intro ? 0.3 : 0.38, attack: b === 0 ? 1.4 : 0.08, release: last ? 2.6 : 0.3,
    cutoff: intro ? (t: number) => 380 + 900 * Math.min(1, (t + b * B) / 7) : drop ? 5600 : 2400,
  });
}
function arp(a: number, b: number, gain = 0.16): void {
  for (let x = a; x < b - 1e-6; x += 0.25) {
    const k = Math.round((x - a) / 0.25);
    S.pluck(keys, at(x) + (k % 2 ? 0.012 : 0), note(chordAt(x).arp[k % 8]!), { gain: gain * (k % 4 === 0 ? 1 : 0.7), decay: 0.14, pan: k % 2 ? 0.3 : -0.3 });
  }
}
arp(CONSOLE.in, 23.5, 0.1);
arp(DROP, 41.5, 0.16);
// b5–14: a lonely three-note motif over each empty place
[[EMPTY.disc[0] + 1, ['A4', 'F4', 'D4']], [EMPTY.partner[0] + 0.5, ['G4', 'E4', 'C4']], [EMPTY.wide[0] + 0.5, ['A4', 'E4', 'D4']]].forEach(([b0, ns]) =>
  (ns as string[]).forEach((n, i) => S.pluck(keys, at((b0 as number) + i * 0.75), note(n), { gain: 0.16, decay: 0.5, pan: (i - 1) * 0.3 })),
);

/* ── The hook ──────────────────────────────────────────────────────────────────────────────────── */
S.impact(fx, at(0), { gain: 0.34, decay: 1.8 });
S.sub(bassBus, at(0), 2.2, note('D1') + 12, { gain: 0.28 });
[0, 2, 4].forEach((b) => S.stab(keys, at(b), notes(['D4', 'F4', 'A4']), { gain: b === 0 ? 0.0 : 0.12 }));
S.whoosh(fx, at(EMPTY.disc[0]) - 0.05, 1.0, { gain: 0.16, lo: 300, hi: 3000 });
S.whoosh(fx, at(EMPTY.partner[0]) - 0.05, 1.0, { gain: 0.14, lo: 300, hi: 3000 });

/* ── The console: clicks on the rings and the presses ──────────────────────────────────────────── */
S.whoosh(fx, at(CONSOLE.in) - 0.08, 0.45, { gain: 0.2, lo: 600, hi: 6000 });
S.whoosh(fx, at(CONSOLE.gmIn) - 0.08, 0.45, { gain: 0.18, lo: 600, hi: 6000 });
[CONSOLE.draft, CONSOLE.ringPublish, CONSOLE.ringBadge, CONSOLE.ringApprove].forEach((b) => S.snap(fx, at(b), { gain: 0.1 }));
[CONSOLE.published, CONSOLE.click].forEach((b) => { S.snap(fx, at(b), { gain: 0.16 }); bell(b, 'A6', 0.08); });
bell(CONSOLE.approved, 'E6', 0.1); bell(CONSOLE.approved + 0.25, 'A6', 0.09);
S.riser(fx, at(22), at(25) - at(22), { gain: 0.2, from: 900, to: 12000 });

/* ── The drop ──────────────────────────────────────────────────────────────────────────────────── */
const stab = (b: number, g = 0.36) => S.stab(keys, at(b), notes(chordAt(b).pad.map((x) => x.replace('3', '4'))), { gain: g });
S.impact(fx, at(DROP), { gain: 0.9, decay: 2.0 });
stab(DROP, 0.5);
['D6', 'A6', 'E7'].forEach((n, i) => bell(DROP + 0.5 + i * 0.08, n, 0.07, (i - 1) * 0.4)); // the second prize lights up
[...PHONE1.screens, ...PHONE2.screens].forEach((s) => { stab(s.at, 0.24); S.whoosh(fx, at(s.at) - 0.08, 0.32, { gain: 0.12, lo: 1500, hi: 6000 }); });
S.whoosh(fx, at(PARTNER.pan[0]) - 0.05, 0.8, { gain: 0.14, lo: 500, hi: 5000 });
['G5', 'C6', 'E6', 'G6'].forEach((n, i) => bell(PARTNER.fill[0] + i * 0.12, n, 0.09, (i - 1.5) * 0.3)); // gold chime: the stand fills

/* ── The end ───────────────────────────────────────────────────────────────────────────────────── */
S.whoosh(fx, at(END.zoom[0]), 1.0, { gain: 0.18, lo: 4000, hi: 400 });
['F5', 'A5', 'C6', 'E6'].forEach((n, i) => bell(END.logo + i * 0.08, n, 0.12, (i - 1.5) * 0.3));
S.kick(drums, at(END.line), { gain: 0.7 }); S.impact(fx, at(END.line), { gain: 0.45, decay: 2.2 });
['D5', 'A5', 'E6', 'F6', 'A6'].forEach((n, i) => bell(END.line + i * 0.05, n, 0.14, (i - 2) * 0.25));
S.sub(bassBus, at(END.line), at(TOTAL_BEATS) - at(END.line) + 1.0, note('D1') + 12, { gain: 0.2 });
END.pulses.forEach((p) => bell(p, 'A6', 0.05));

/* ── Mix ───────────────────────────────────────────────────────────────────────────────────────── */
S.duck(bassBus, kicks, { depth: 0.85, release: 0.15 });
S.duck(pads, kicks, { depth: 0.4, release: 0.22 });
S.duck(keys, kicks, { depth: 0.2, release: 0.18 });
const sends = new Bus(LEN);
S.delay(keys, sends, { time: B * 0.75, feedback: 0.3, mix: 0.16 });
S.reverb(keys, sends, { decay: 2.6, mix: 0.22 });
S.reverb(pads, sends, { decay: 3.0, mix: 0.18 });
S.reverb(drums, sends, { decay: 1.1, mix: 0.05, size: 0.6 });
S.reverb(fx, sends, { decay: 3.0, mix: 0.24 });
const master = new Bus(LEN);
master.mix(drums, 0.9).mix(bassBus, 1).mix(pads, 1.1).mix(keys, 1.05).mix(fx, 1).mix(sends, 1);
// the breath: everything stops at b25; a reverse swell of the drop chord carries the silence into the hit
const sil0 = Math.round(at(25) * S.SR), sil1 = Math.round(at(DROP) * S.SR);
for (let i = sil0; i < sil1; i++) { const k = 1 - Math.min(1, (i - sil0) / (0.03 * S.SR)); master.L[i] *= k; master.R[i] *= k; }
const swell = new Bus(0.6);
S.supersaw(swell, 0, 0.5, notes(CH.Dm9!.pad), { gain: 0.6, attack: 0.01, release: 0.08, cutoff: 6000 });
swell.L.reverse(); swell.R.reverse();
for (let i = 0; i < swell.n; i++) { const k = (i / swell.n) ** 2; swell.L[i] *= k; swell.R[i] *= k; }
master.mix(swell, 1, Math.round((at(DROP) - 0.6) * S.SR));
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
console.log(`score: ${(master.n / S.SR).toFixed(2)} s (film ${end.toFixed(2)} s), peak before norm ${peak.toFixed(2)} → ${out}`);
