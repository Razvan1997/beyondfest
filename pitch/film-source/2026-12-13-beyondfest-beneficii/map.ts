/**
 * THE MAP (from the organizers film, re-timed): the festival's REAL zones (zones.ts) on a tilted ground plane, the REAL
 * landmarks and chest of the AR app as sprites, and the drawn crowd, which moves zone to zone with the benefits.
 * Upright things are drawn in SCREEN space at `project()` (the engine camera's maths), sorted far → near.
 */
import { clamp, ease, mix, noise, type Renderer } from '../../engine';
import { BEN0, BEN_LEN, beatsAt } from './beat';
import { C, glowTex, mono, prog, rnd } from './lib';
import { PERIMETER, PLACED, ZONES } from './zones';

export const PX = 7;
const DIST0 = 540 / Math.tan((15 * Math.PI) / 180);
export interface Cam { fx: number; fy: number; zoom: number; tilt: number }

const B = (i: number) => BEN0 + i * BEN_LEN;
// camera keys; two keys at (almost) the same beat = a hard cut (always hidden under a colour wipe)
const KEYS: Array<{ b: number; fx: number; fy: number; zoom: number; tilt: number }> = [
  { b: 0, fx: -60, fy: -50, zoom: 2.05, tilt: 44 },
  { b: 4, fx: -58, fy: -46, zoom: 1.8, tilt: 50 },
  { b: 4.5, fx: 60, fy: -50, zoom: 2.0, tilt: 52 }, // whip 1 → the small stage
  { b: 6, fx: 62, fy: -48, zoom: 2.05, tilt: 52 },
  { b: 6.5, fx: 66, fy: 26, zoom: 1.95, tilt: 52 }, // whip 2 → the partners' zone
  { b: 7.99, fx: 66, fy: 28, zoom: 2.0, tilt: 52 },
  { b: 8, fx: 0, fy: -6, zoom: 1.12, tilt: 50 },
  { b: 11.99, fx: 4, fy: -6, zoom: 1.18, tilt: 50 },
  { b: B(0), fx: 6, fy: -34, zoom: 1.5, tilt: 52 },
  { b: B(1) - 0.01, fx: 12, fy: -30, zoom: 1.56, tilt: 52 },
  { b: B(1), fx: -50, fy: -36, zoom: 1.9, tilt: 52 },
  { b: B(1) + 0.9, fx: 0, fy: -4, zoom: 1.04, tilt: 56 }, // whip-zoom out: the whole festival
  { b: B(2) - 0.01, fx: 0, fy: -4, zoom: 1.1, tilt: 56 },
  { b: B(2), fx: 0, fy: -8, zoom: 1.22, tilt: 54 },
  { b: B(3) - 0.01, fx: 4, fy: -6, zoom: 1.28, tilt: 54 },
  { b: B(3), fx: 58, fy: 30, zoom: 1.85, tilt: 52 },
  { b: B(4) - 0.01, fx: 60, fy: 32, zoom: 1.95, tilt: 52 },
  { b: B(4), fx: 0, fy: -4, zoom: 1.0, tilt: 54 },
  { b: 47.99, fx: 6, fy: -4, zoom: 1.08, tilt: 54 },
  { b: 48, fx: 0, fy: -44, zoom: 0.9, tilt: 50 },
  { b: 60, fx: 0, fy: -44, zoom: 0.97, tilt: 50 },
];
export function camAt(t: number): Cam {
  const b = beatsAt(t);
  let i = 0;
  while (i < KEYS.length - 2 && b >= KEYS[i + 1]!.b) i++;
  const a = KEYS[i]!, z = KEYS[i + 1]!;
  const e = ease.inOutCubic(clamp((b - a.b) / (z.b - a.b)));
  return { fx: mix(a.fx, z.fx, e), fy: mix(a.fy, z.fy, e), zoom: mix(a.zoom, z.zoom, e), tilt: mix(a.tilt, z.tilt, e) };
}
export function engineCamera(c: Cam): { x: number; y: number; zoom: number } {
  const t = (c.tilt * Math.PI) / 180;
  return { x: 960 + c.fx * PX, y: 540 + Math.cos(t) * c.fy * PX, zoom: c.zoom };
}
export function project(c: Cam, mx: number, my: number, h = 0): { x: number; y: number; k: number } {
  const t = (c.tilt * Math.PI) / 180;
  const cam = engineCamera(c);
  const X = 960 + mx * PX, Y = 540 + Math.cos(t) * my * PX - h, Z = Math.sin(t) * my * PX;
  const k = DIST0 / (DIST0 / c.zoom - Z);
  return { x: 960 + k * (X - cam.x), y: 540 + k * (Y - cam.y), k };
}

// ── Ground ───────────────────────────────────────────────────────────────────────────────────────
const M = 40;
const GW = (210 + 2 * M) * PX, GH = (150 + 2 * M) * PX;
const toCanvas = (p: readonly [number, number]): [number, number] => [(p[0] + 105 + M) * PX, (p[1] + 75 + M) * PX];
function groundTex(r: Renderer) {
  return r.textures.canvas('ground', GW, GH, (c) => {
    c.fillStyle = C.ground;
    c.fillRect(0, 0, GW, GH);
    c.strokeStyle = 'rgba(255,255,255,0.035)';
    c.lineWidth = 2;
    for (let x = 0; x < GW; x += 12 * PX) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, GH); c.stroke(); }
    for (let y = 0; y < GH; y += 12 * PX) { c.beginPath(); c.moveTo(0, y); c.lineTo(GW, y); c.stroke(); }
    const per = PERIMETER.map(toCanvas);
    c.fillStyle = '#101319';
    c.beginPath(); per.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill();
    for (const z of ZONES) {
      const pts = z.poly.map((p) => toCanvas(p as unknown as readonly [number, number]));
      c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
      c.fillStyle = z.kind === 'Forbidden' ? 'rgba(229,72,77,0.07)' : z.key === 'central-alley' ? '#12161c' : C.zone;
      c.fill();
      c.strokeStyle = z.kind === 'Forbidden' ? 'rgba(229,72,77,0.45)' : C.zoneLine;
      c.lineWidth = 3;
      c.stroke();
      if (z.kind === 'Forbidden') {
        c.save(); c.clip();
        c.strokeStyle = 'rgba(229,72,77,0.18)'; c.lineWidth = 3;
        for (let d = -GH; d < GW; d += 22) { c.beginPath(); c.moveTo(d, 0); c.lineTo(d + GH, GH); c.stroke(); }
        c.restore();
      }
    }
    c.setLineDash([18, 12]);
    c.strokeStyle = 'rgba(160,150,255,0.35)';
    c.lineWidth = 3;
    c.beginPath(); per.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke();
  });
}
function zoneLitTex(r: Renderer, key: string) {
  return r.textures.canvas(`lit:${key}`, GW, GH, (c) => {
    const z = ZONES.find((q) => q.key === key)!;
    const pts = z.poly.map((p) => toCanvas(p as unknown as readonly [number, number]));
    c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
    c.fillStyle = 'rgba(255,255,255,0.04)';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 5;
    c.stroke();
  });
}

// ── The crowd ────────────────────────────────────────────────────────────────────────────────────
type Group = 'stay' | 'disc' | 'chill' | 'prize' | 'partner' | 'idle';
interface Person { home: [number, number]; group: Group; dest: [number, number]; go: number; dur: number; lane: number }
const MAIN: [number, number] = [-60, -37];
export const DISC: [number, number] = [60, -39];
export const PART: [number, number] = [62, 33];
export const CHILL: [number, number] = [-62, 34];
export const PRIZE: [number, number] = [0, 50];
const PATHS: Record<string, Array<[number, number]>> = {
  disc: [[-46, -22], [-38, -4], [0, -3], [38, -4], [54, -22]],
  partner: [[-44, -20], [-34, -3], [8, -2], [34, 4], [48, 20]],
  chill: [[-56, -18], [-60, -3], [-62, 14]],
  prize: [[-46, -18], [-32, -3], [-6, 8], [0, 28]],
};
const DEST: Record<string, { c: [number, number]; r: [number, number] }> = {
  disc: { c: DISC, r: [22, 11] }, partner: { c: PART, r: [15, 10] }, chill: { c: CHILL, r: [18, 12] }, prize: { c: PRIZE, r: [11, 8] },
};
const GO: Record<string, { from: number; spread: number; dur: [number, number] }> = {
  disc: { from: B(0) + 0.5, spread: 2.6, dur: [2.4, 3.4] },
  chill: { from: B(1) + 0.6, spread: 2.2, dur: [2.2, 3.0] },
  prize: { from: B(1) + 0.8, spread: 2.2, dur: [2.2, 3.0] },
  partner: { from: B(3) + 0.4, spread: 2.4, dur: [2.2, 3.2] },
};
const N = 300;
export const PEOPLE: Person[] = [];
for (let i = 0; i < N; i++) {
  // the main stage overflows: the crowd spills past its zone into the alley
  const a = rnd(i, 1) * Math.PI * 2, rr = Math.sqrt(rnd(i, 2));
  const home: [number, number] = [MAIN[0] + Math.cos(a) * rr * 33, MAIN[1] + Math.sin(a) * rr * 20 + 4];
  const g: Group = i < 70 ? 'disc' : i < 120 ? 'chill' : i < 160 ? 'prize' : i < 220 ? 'partner' : 'stay';
  const da = rnd(i, 3) * Math.PI * 2, dr = Math.sqrt(rnd(i, 4));
  const d = DEST[g] ?? { c: home, r: [0, 0] as [number, number] };
  const dest: [number, number] = [d.c[0] + Math.cos(da) * dr * d.r[0], d.c[1] + Math.sin(da) * dr * d.r[1]];
  const gg = GO[g];
  PEOPLE.push({ home, group: g, dest, go: gg ? gg.from + rnd(i, 5) * gg.spread : 1e9, dur: gg ? gg.dur[0] + rnd(i, 6) * (gg.dur[1] - gg.dur[0]) : 1, lane: (rnd(i, 7) - 0.5) * 7 });
}
const IDLE: Array<[number, number]> = [[52, -36], [70, -30], [74, 40], [-70, 30], [4, 45], [30, -6]];
IDLE.forEach((p, i) => PEOPLE.push({ home: p, group: 'idle', dest: p, go: 1e9, dur: 1, lane: i }));

function along(path: Array<[number, number]>, u: number): [number, number] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) { const l = Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]); seg.push(l); total += l; }
  let d = u * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]! || i === seg.length - 1) { const k = clamp(d / seg[i]!); return [mix(path[i]![0], path[i + 1]![0], k), mix(path[i]![1], path[i + 1]![1], k)]; }
    d -= seg[i]!;
  }
  return path[path.length - 1]!;
}
function personAt(p: Person, i: number, t: number): [number, number] {
  const b = beatsAt(t);
  const sway: [number, number] = [noise(t * 0.5, i * 1.7) * 1.0, noise(t * 0.45, i * 2.3 + 9) * 0.7];
  if (p.group === 'stay' || p.group === 'idle' || b < p.go) return [p.home[0] + sway[0], p.home[1] + sway[1]];
  const u = ease.inOutQuad(clamp((b - p.go) / p.dur));
  const full: Array<[number, number]> = [p.home, ...PATHS[p.group]!.map(([x, y]) => [x, y + p.lane] as [number, number]), p.dest];
  const [x, y] = along(full, u);
  return [x + sway[0] * u, y + sway[1] * u];
}
function arrived(group: Group, t: number): number {
  const b = beatsAt(t);
  let n = 0, all = 0;
  for (const p of PEOPLE) if (p.group === group) { all++; n += clamp((b - p.go) / p.dur); }
  return all ? n / all : 0;
}
function drawTrail(r: Renderer, path: Array<[number, number]>, reveal: number, opacity: number): void {
  if (reveal <= 0 || opacity <= 0.01) return;
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  const step = 4.2, show = reveal * total;
  for (let d = 0; d < show; d += step) {
    const [x, y] = along(path, d / total);
    const [x2, y2] = along(path, Math.min(1, (d + 0.5) / total));
    const head = clamp((show - d) / 10);
    r.quad({ color: C.lime, x: x * PX, y: y * PX, w: 2.3 * PX, h: 0.55 * PX, radius: 2, rotZ: Math.atan2(y2 - y, x2 - x), opacity: opacity * (0.35 + 0.65 * head) });
  }
}

const SPRITE = {
  stage: { url: '/media/map/stage.png', size: 215, ay: 0.836 },
  sponsor_stand: { url: '/media/map/sponsor_stand.png', size: 200, ay: 0.845 },
  prize_stand: { url: '/media/map/prize_stand.png', size: 180, ay: 0.8 },
  chest: { url: '/media/map/chest.png', size: 230, ay: 0.69 },
  beam: { url: '/media/map/beam-fade.png', size: 230 * 3.34 * 0.72, ay: 0.707 },
} as const;
const LANDMARKS: Array<{ kind: keyof typeof SPRITE; at: [number, number] }> = [
  { kind: 'stage', at: [-60, -60] }, { kind: 'stage', at: [60, -60] }, { kind: 'sponsor_stand', at: [76, 22] }, { kind: 'prize_stand', at: [0, 40] },
];
const PARTNER_CHEST: [number, number] = [57.2, 40.2];
// the app's own zone names (world.json): the film speaks Romanian
const LABELS: Array<{ key: string; text: string; at: [number, number] }> = [
  { key: 'main-stage', text: 'Main Stage', at: [-60, -18] }, { key: 'discovery-stage', text: 'Discovery Stage', at: [60, -18] },
  { key: 'sponsor-corner', text: 'Zona Partenerilor', at: [62, 58] }, { key: 'chill-zone', text: 'Chill Zone', at: [-62, 58] },
  { key: 'prize-point', text: 'Punct de premii', at: [0, 62] }, { key: 'central-alley', text: 'Aleea centrală', at: [-70, -3] },
  { key: 'backstage', text: 'Backstage', at: [0, -48] },
];

export interface MapLook {
  dim: number;
  lit: { disc: number; partner: number; chill: number; prize: number };
  beams: { disc: number; partner: number };
  /** the Discovery chest's fall: 0 (high above, unseen) → 1 (landed) */
  drop: number;
  labels: number;
}
export function drawMap(r: Renderer, t: number, cam: Cam, look: MapLook): void {
  const b = beatsAt(t);
  const tilt = (cam.tilt * Math.PI) / 180;
  const dim = look.dim;
  r.group({ x: 960, y: 540, rotX: tilt }, () => {
    r.quad({ color: C.space, x: 0, y: 0, w: GW * 3, h: GH * 3, brightness: dim });
    r.quad({ tex: groundTex(r), x: 0, y: 0, w: GW, h: GH, brightness: dim });
    const left = 1 - 0.45 * arrived('disc', t) - 0.3 * (arrived('chill', t) + arrived('prize', t)) / 2;
    const breathe = 0.85 + 0.15 * Math.cos(((b % 2) / 2) * Math.PI * 2);
    r.quad({ tex: glowTex(r), x: MAIN[0] * PX, y: (MAIN[1] - 2) * PX, w: 110 * PX, h: 66 * PX, blend: 'add', tint: C.warm, tintMix: 1, opacity: 0.55 * breathe * dim * left });
    const lit = (key: string, v: number) => { if (v > 0.01) r.quad({ tex: zoneLitTex(r, key), x: 0, y: 0, w: GW, h: GH, blend: 'add', tint: C.lime, tintMix: 1, opacity: 0.85 * v * dim }); };
    lit('discovery-stage', look.lit.disc); lit('sponsor-corner', look.lit.partner); lit('chill-zone', look.lit.chill); lit('prize-point', look.lit.prize);
    const glow = (at: [number, number], v: number, col: string, w: number, h: number) => { if (v > 0.01) r.quad({ tex: glowTex(r), x: at[0] * PX, y: at[1] * PX, w: w * PX, h: h * PX, blend: 'add', tint: col, tintMix: 1, opacity: 0.5 * v * dim }); };
    glow(DISC, arrived('disc', t), C.warm, 80, 46); glow(PART, arrived('partner', t), C.gold, 62, 44);
    glow(CHILL, arrived('chill', t), C.warm, 64, 44); glow(PRIZE, arrived('prize', t), C.warm, 44, 34);
    const trail = (g: string, dest: [number, number], from: number, fadeAt: number) =>
      drawTrail(r, [MAIN, ...PATHS[g]!, dest], prog(t, from - 0.25, from + 1.5, ease.outCubic), (1 - 0.6 * prog(t, fadeAt, fadeAt + 2)) * dim);
    trail('disc', DISC, GO.disc!.from, B(1)); trail('chill', CHILL, GO.chill!.from, B(2)); trail('prize', PRIZE, GO.prize!.from, B(2)); trail('partner', PART, GO.partner!.from, B(4));
  });

  const items: Array<{ d: number; draw: () => void }> = [];
  for (const L of LANDMARKS) {
    const p = project(cam, L.at[0], L.at[1]);
    const s = SPRITE[L.kind];
    items.push({ d: L.at[1], draw: () => r.image(s.url, { x: p.x, y: p.y, w: s.size * p.k, h: s.size * p.k, ay: s.ay, brightness: dim, screen: true }) });
  }
  {
    const p = project(cam, -60, -60, 60);
    const flash = Math.exp(-((b % 1) * 4));
    r.quad({ tex: glowTex(r), x: p.x, y: p.y, w: 260 * p.k, h: 200 * p.k, blend: 'add', tint: C.warm, tintMix: 1, opacity: (0.25 + 0.25 * flash) * dim, screen: true });
  }
  const chest = (at: [number, number], on: number, d: number, fall: number) => {
    if (on <= 0.001 && fall <= 0.001) return;
    const p = project(cam, at[0], at[1]);
    items.push({
      d,
      draw: () => {
        const lift = (1 - fall) * 520 * p.k;
        r.image(SPRITE.beam.url, { x: p.x, y: p.y, w: SPRITE.beam.size * p.k, h: SPRITE.beam.size * p.k, ay: SPRITE.beam.ay, scaleY: Math.max(0.001, ease.outCubic(on)), opacity: 0.6 * Math.min(1, on * 2) * dim, blend: 'add', screen: true });
        r.quad({ tex: glowTex(r), x: p.x, y: p.y - 10 * p.k, w: 160 * p.k, h: 90 * p.k, blend: 'add', tint: C.lime, tintMix: 1, opacity: 0.6 * Math.min(1, on * 2) * dim, screen: true });
        r.image(SPRITE.chest.url, { x: p.x, y: p.y - lift, w: SPRITE.chest.size * p.k, h: SPRITE.chest.size * p.k, ay: SPRITE.chest.ay, brightness: dim, opacity: Math.min(1, fall * 3), screen: true });
      },
    });
  };
  chest(PLACED as [number, number], look.beams.disc, PLACED[1], look.drop);
  chest(PARTNER_CHEST, look.beams.partner, PARTNER_CHEST[1], look.beams.partner > 0 ? 1 : 0);

  PEOPLE.forEach((pp, i) => {
    const [x, y] = personAt(pp, i, t);
    const p = project(cam, x, y);
    const moving = pp.group !== 'stay' && pp.group !== 'idle' && b > pp.go && b < pp.go + pp.dur;
    const bob = moving ? Math.abs(Math.sin((t * 8 + i) * 1.3)) * 1.8 : 0;
    const warmth = pp.group === 'idle' ? 0.55 : 1;
    items.push({ d: y, draw: () => r.quad({ color: C.person, x: p.x, y: p.y - bob * p.k, w: 5.5 * p.k, h: 13 * p.k, ay: 1, radius: 2.75 * p.k, brightness: warmth * dim, screen: true }) });
  });
  items.sort((a, z) => a.d - z.d).forEach((it) => it.draw());

  if (look.labels > 0.01) {
    for (const L of LABELS) {
      const z = ZONES.find((q) => q.key === L.key)!;
      const p = project(cam, L.at[0], L.at[1]);
      const litv = L.key === 'discovery-stage' ? look.lit.disc : L.key === 'sponsor-corner' ? look.lit.partner : L.key === 'chill-zone' ? look.lit.chill : L.key === 'prize-point' ? look.lit.prize : 0;
      const col = litv > 0.5 ? C.lime : z.kind === 'Forbidden' ? '#d07a7d' : '#9aa0aa';
      r.text(mono(Math.max(9, 15 * p.k), col), L.text, { x: p.x, y: p.y, anchor: 'baseline-center', opacity: look.labels * dim, screen: true });
    }
  }
}
