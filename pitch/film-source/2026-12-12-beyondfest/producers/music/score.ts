/**
 * THE SCORE of «The forgotten chest» — composed for the film on its own clock: 120 BPM (a beat is 30 frames), C minor,
 * a chord a bar (Cm9 · Abmaj9 · Ebmaj9 · Bb6/9), bars on beats 0, 4, 8 … Every hit sits on the frame of its picture: the
 * times are beat.ts's (one source). The synth is the house one of «One tab» (imported, not copied).
 *
 *   b0–4     night: a low boom, a filtered pad; a bell when the eyes open, a blink, a sad two-note sigh
 *   b4–16    the three tries: a boing per hop · snaps on the flapping lid · a shimmer when the light goes on, a
 *            stutter when it flickers, a sad bwomp when it dies
 *   b16–24   the phone: the groove comes in (half-time), a ping per screen, a riser and a whoosh into the dive
 *   b24–27   the crowd walks in: a snare roll and a riser
 *   b27      ONE BEAT OF SILENCE (a reverse swell only)
 *   b28–40   the DROP: impact, full groove, token sparkles, a stab per screen
 *   b40–52   the punchline: the groove lets go; the logo's chord, «Play it.» lands, the wink's ding, the chord rings
 *
 *   node <repo>/server/node_modules/tsx/dist/cli.mjs producers/music/score.ts <out.wav>
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CROWD, DIVE, DROP, END, HOOK, PHONE2_IN, PHONE_IN, RAIN, SCREENS, SCREENS2, TOTAL_BEATS, TRY, sec } from '../../beat';
// @ts-ignore -- a plain ES module, no types
import * as S from '../../../2026-10-18-one-tab/producers/music/synth.mjs';

const { Bus, note, notes } = S;
S.reseed(12);
const B = 0.5;
const LEN = sec(TOTAL_BEATS) + 2.5;
const at = (b: number): number => sec(b);

type Chord = { root: string; pad: string[]; arp: string[] };
const CH: Record<string, Chord> = {
  Cm9: { root: 'C2', pad: ['Eb3', 'G3', 'Bb3', 'D4'], arp: ['C4', 'Eb4', 'G4', 'Bb4', 'D5', 'Bb4', 'G4', 'Eb4'] },
  Ab9: { root: 'Ab1', pad: ['Eb3', 'G3', 'Bb3', 'C4'], arp: ['Ab3', 'C4', 'Eb4', 'G4', 'Bb4', 'G4', 'Eb4', 'C4'] },
  Eb9: { root: 'Eb2', pad: ['G3', 'Bb3', 'D4', 'F4'], arp: ['Eb4', 'G4', 'Bb4', 'D5', 'F5', 'D5', 'Bb4', 'G4'] },
  Bb69: { root: 'Bb1', pad: ['F3', 'G3', 'C4', 'D4'], arp: ['Bb3', 'D4', 'F4', 'G4', 'C5', 'G4', 'F4', 'D4'] },
};
const CYCLE = [CH.Cm9!, CH.Ab9!, CH.Eb9!, CH.Bb69!];
const chordAt = (b: number): Chord => (b >= 40 ? (b >= 48 ? CH.Cm9! : b >= 44 ? CH.Eb9! : CH.Ab9!) : CYCLE[Math.floor(b / 4) % 4]!);

const drums = new Bus(LEN), bassBus = new Bus(LEN), pads = new Bus(LEN), keys = new Bus(LEN), fx = new Bus(LEN);
const kicks: number[] = [];
const bell = (b: number, n: string, g = 0.14, p = 0) => S.bell(keys, at(b), note(n), { gain: g, pan: p });

/* ── Drums ─────────────────────────────────────────────────────────────────────────────────────── */
function groove(a: number, b: number, full: boolean, o: { hats?: number; shaker?: number } = {}): void {
  for (let x = Math.ceil(a - 1e-6); x < b - 1e-6; x++) {
    const inBar = ((x % 4) + 4) % 4;
    if (inBar === 0 || (full && inBar === 2)) { S.kick(drums, at(x), { gain: full ? 0.8 : 0.6 }); kicks.push(at(x)); }
    if (full && inBar === 2 && x + 0.75 < b) { S.kick(drums, at(x + 0.75), { gain: 0.45 }); kicks.push(at(x + 0.75)); }
    if (full && (inBar === 1 || inBar === 3)) S.clap(drums, at(x), { gain: 0.5 });
    S.hat(drums, at(x + 0.5), { gain: o.hats ?? 0.34, decay: 0.05 });
    for (let k = 0; k < 4; k++) S.shaker(drums, at(x + k / 4) + (k % 2 ? 0.012 : 0), { gain: (o.shaker ?? 0.09) * (k === 2 ? 1.5 : 1) });
  }
}
groove(4, 16, false, { hats: 0.18, shaker: 0.05 });
groove(PHONE_IN, CROWD.from, true, { hats: 0.3 });
groove(CROWD.from, CROWD.breath, false, { hats: 0.36, shaker: 0.12 });
for (let x = 24; x < 27; x += 0.25) S.snare(drums, at(x), { gain: 0.06 + 0.2 * ((x - 24) / 3), decay: 0.07 });
for (let x = 26; x < 27; x += 0.125) S.snare(drums, at(x), { gain: 0.08 + 0.18 * (x - 26), decay: 0.05 });
groove(DROP, END.in, true, { hats: 0.44, shaker: 0.12 });

/* ── Bass ──────────────────────────────────────────────────────────────────────────────────────── */
function bassline(a: number, b: number, gain = 1): void {
  for (let x = a; x < b - 1e-6; x += 0.5) {
    const r = note(chordAt(x).root);
    const up = Math.round((x - a) / 0.5) % 4 === 3 ? 12 : 0;
    S.sub(bassBus, at(x), 0.22, r + 12, { gain: 0.4 * gain });
    S.bass(bassBus, at(x), 0.2, r + 24 + up, { gain: 0.24 * gain, cutoff: 300, env: 1600 });
  }
}
bassline(PHONE_IN, CROWD.breath, 0.9);
bassline(DROP, END.in, 1.1);

/* ── Pads and arps ─────────────────────────────────────────────────────────────────────────────── */
for (let bar = 0; bar < TOTAL_BEATS / 4; bar++) {
  const b = bar * 4;
  if (b === 24) {
    S.supersaw(pads, at(b), 3 * B - 0.03, notes(chordAt(b).pad), { gain: 0.42, attack: 0.06, release: 0.2, cutoff: (t: number) => 1500 + 2500 * Math.min(1, t / 1.5) });
    continue;
  }
  const intro = b < 16, last = b === 48;
  S.supersaw(pads, at(b), (last ? 4 + 5 : 4) * B - 0.03, notes(chordAt(b).pad), {
    gain: b >= DROP && b < 40 ? 0.5 : intro ? 0.3 : 0.4, attack: b === 0 ? 1.0 : 0.06, release: last ? 2.4 : 0.3,
    cutoff: intro ? (t: number) => 450 + 700 * Math.min(1, t / 3) : b >= DROP && b < 40 ? 5200 : 2600,
  });
}
function arp(a: number, b: number, gain = 0.16): void {
  for (let x = a; x < b - 1e-6; x += 0.25) {
    const k = Math.round((x - a) / 0.25);
    S.pluck(keys, at(x) + (k % 2 ? 0.012 : 0), note(chordAt(x).arp[k % 8]!), { gain: gain * (k % 4 === 0 ? 1 : 0.7), decay: 0.14, pan: k % 2 ? 0.3 : -0.3 });
  }
}
arp(PHONE_IN, CROWD.breath, 0.13);
arp(DROP, END.in, 0.17);

/* ── ACT 1: the hook ───────────────────────────────────────────────────────────────────────────── */
S.impact(fx, at(0), { gain: 0.32, decay: 1.6 });
S.sub(bassBus, at(0), 2.0, note('C1') + 12, { gain: 0.26 });
bell(HOOK.eyesOpen, 'G5', 0.12); bell(HOOK.eyesOpen + 0.25, 'C6', 0.1);
S.snap(fx, at(HOOK.blink + 0.12), { gain: 0.12 });
bell(HOOK.sigh, 'Eb5', 0.11); bell(HOOK.sigh + 0.5, 'D5', 0.1);

/* ── ACT 2: the three tries ────────────────────────────────────────────────────────────────────── */
TRY.hop.hops.forEach((h, i) => S.bwomp(fx, at(h), { gain: 0.16, from: note(['G3', 'C4', 'G4'][i]!), drop: -12, dur: 0.35 }));
bell(TRY.hop.look, 'Eb5', 0.09);
for (let x = TRY.wave.from; x < TRY.wave.to; x += 0.25) S.snap(fx, at(x), { gain: 0.07 + 0.05 * (Math.round(x * 4) % 2) });
S.whoosh(fx, at(TRY.wave.bubble) - 0.05, 0.4, { gain: 0.18, lo: 800, hi: 5000 });
S.stab(keys, at(TRY.wave.bubble), notes(['C5', 'Eb5', 'G5']), { gain: 0.22 });
bell(TRY.wave.look, 'D5', 0.09);
S.riser(fx, at(TRY.light.open), at(TRY.light.beam + 0.6) - at(TRY.light.open), { gain: 0.14, from: 2000, to: 12000 });
['C6', 'G6', 'D7', 'G7'].forEach((n, i) => bell(TRY.light.beam + i * 0.12, n, 0.08, (i - 1.5) * 0.3));
for (let k = 0; k < 6; k++) S.snap(fx, at(TRY.light.flicker + k * 0.08), { gain: 0.06 });
S.bwomp(fx, at(TRY.light.off), { gain: 0.22, from: note('Eb4'), drop: 12, dur: 0.9 });

/* ── ACTS 3–5: the phone, the dive, the crowd ─────────────────────────────────────────────────── */
S.whoosh(fx, at(PHONE_IN) - 0.05, 0.5, { gain: 0.22, lo: 400, hi: 4000 });
S.impact(fx, at(PHONE_IN), { gain: 0.3, decay: 0.8 });
SCREENS.slice(1).forEach((s, i) => bell(s.at, ['G6', 'Bb6'][i % 2]!, 0.1));
S.riser(fx, at(22), at(DIVE[1]) - at(22), { gain: 0.16, from: 1500, to: 10000 });
S.whoosh(fx, at(DIVE[0]), at(DIVE[1]) - at(DIVE[0]) + 0.1, { gain: 0.3, lo: 500, hi: 9000 });
S.riser(fx, at(CROWD.from), at(CROWD.breath) - at(CROWD.from), { gain: 0.22, from: 800, to: 13000 });

/* ── ACT 6: the drop ───────────────────────────────────────────────────────────────────────────── */
const stab = (b: number, g = 0.38) => S.stab(keys, at(b), notes(chordAt(b).pad.map((x) => x.replace('3', '4'))), { gain: g });
S.impact(fx, at(DROP), { gain: 0.85, decay: 1.8 });
stab(DROP, 0.55);
for (let k = 0; k < 40; k++) {
  const b = RAIN[0] + 0.1 + k * ((RAIN[1] - RAIN[0] - 0.4) / 40) + (k % 3) * 0.03;
  S.bell(keys, at(b), note(['C7', 'Eb7', 'F7', 'G7', 'Bb7'][k % 5]!), { gain: 0.035, pan: ((k % 3) - 1) * 0.6, decay: 0.22, index: 2 });
}
S.whoosh(fx, at(PHONE2_IN) - 0.05, 0.45, { gain: 0.2, lo: 600, hi: 5000 });
SCREENS2.slice(1).forEach((s) => { stab(s.at, 0.26); S.whoosh(fx, at(s.at) - 0.08, 0.3, { gain: 0.12, lo: 1500, hi: 6000 }); });

/* ── ACT 9: the punchline ──────────────────────────────────────────────────────────────────────── */
S.whoosh(fx, at(END.in), 0.8, { gain: 0.2, lo: 4000, hi: 400 });
['Eb5', 'G5', 'Bb5', 'D6'].forEach((n, i) => bell(END.logo + i * 0.08, n, 0.12, (i - 1.5) * 0.3));
bell(END.line1, 'G5', 0.08);
S.kick(drums, at(END.line2), { gain: 0.7 }); S.impact(fx, at(END.line2), { gain: 0.5, decay: 2.0 });
['C5', 'G5', 'D6', 'Eb6', 'G6'].forEach((n, i) => bell(END.line2 + i * 0.05, n, 0.15, (i - 2) * 0.25));
S.sub(bassBus, at(END.line2), at(TOTAL_BEATS) - at(END.line2) + 1.2, note('C1') + 12, { gain: 0.22 });
bell(END.wink, 'C7', 0.16); bell(END.wink + 0.1, 'G7', 0.1);

/* ── Mix ───────────────────────────────────────────────────────────────────────────────────────── */
S.duck(bassBus, kicks, { depth: 0.85, release: 0.15 });
S.duck(pads, kicks, { depth: 0.4, release: 0.22 });
S.duck(keys, kicks, { depth: 0.22, release: 0.18 });
const sends = new Bus(LEN);
S.delay(keys, sends, { time: B * 0.75, feedback: 0.3, mix: 0.15 });
S.reverb(keys, sends, { decay: 2.4, mix: 0.2 });
S.reverb(pads, sends, { decay: 2.8, mix: 0.17 });
S.reverb(drums, sends, { decay: 1.1, mix: 0.06, size: 0.6 });
S.reverb(fx, sends, { decay: 3.0, mix: 0.24 });
const master = new Bus(LEN);
master.mix(drums, 0.9).mix(bassBus, 1).mix(pads, 1.15).mix(keys, 1.05).mix(fx, 1).mix(sends, 1);
// the breath: everything above stops at beat 27; a reverse swell of the drop chord carries the silence into the hit
const swell = new Bus(0.6);
S.supersaw(swell, 0, 0.5, notes(CH.Cm9!.pad), { gain: 0.6, attack: 0.01, release: 0.08, cutoff: 6000 });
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
