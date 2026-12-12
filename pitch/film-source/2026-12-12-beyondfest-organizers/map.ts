/**
 * THE MAP: the festival's REAL zones (zones.ts, from the capture instance) laid on a tilted ground plane, the REAL
 * landmarks and chest of the AR app as sprites (pitch/tools/chest-sprites/entry-map.tsx), and the drawn crowd.
 *
 * Space: map metres (x east, y south) → map px (× PX) → the ground group (rotX = tilt) at the frame centre. Upright
 * things (people, sprites, labels) are drawn in SCREEN space at the point `project()` gives: the same maths as the
 * engine's camera (renderer.ts makeView), so they stand on the plane the engine draws.
 */
import { clamp, ease, mix, noise, type Renderer } from '../../engine';
import { DROP, FLOW_A, PARTNER, beatsAt } from './beat';
import { C, bump, glowTex, mono, prog, rnd } from './lib';
import { PERIMETER, PLACED, ZONES } from './zones';

export const PX = 7; // px per metre on the ground
const DIST0 = 540 / Math.tan((15 * Math.PI) / 180); // the engine's camera distance at fov 30

export interface Cam { fx: number; fy: number; zoom: number; tilt: number }

// ── The camera, keyframed on beats (focus in map metres) ─────────────────────────────────────────
const KEYS: Array<{ b: number; fx: number; fy: number; zoom: number; tilt: number }> = [
  { b: 0, fx: -60, fy: -46, zoom: 2.15, tilt: 30 },
  { b: 5, fx: -48, fy: -40, zoom: 1.6, tilt: 52 },
  { b: 7.5, fx: 60, fy: -50, zoom: 1.95, tilt: 52 },
  { b: 9.5, fx: 62, fy: -48, zoom: 2.0, tilt: 52 },
  { b: 11.5, fx: 66, fy: 26, zoom: 1.95, tilt: 52 },
  { b: 14, fx: 8, fy: 2, zoom: 1.12, tilt: 50 },
  { b: 22.5, fx: 8, fy: 0, zoom: 1.18, tilt: 50 },
  { b: 25, fx: 50, fy: -34, zoom: 1.8, tilt: 52 },
  { b: 26, fx: 4, fy: -30, zoom: 1.42, tilt: 52 },
  { b: 33.5, fx: 4, fy: -26, zoom: 1.38, tilt: 52 },
  { b: 35, fx: 14, fy: 8, zoom: 1.32, tilt: 52 },
  { b: 41.5, fx: 22, fy: 14, zoom: 1.38, tilt: 52 },
  { b: 44.5, fx: 0, fy: -45, zoom: 0.9, tilt: 50 },
  { b: 56, fx: 0, fy: -45, zoom: 0.95, tilt: 50 },
];
export function camAt(t: number): Cam {
  const b = beatsAt(t);
  let i = 0;
  while (i < KEYS.length - 2 && b >= KEYS[i + 1]!.b) i++;
  const a = KEYS[i]!, z = KEYS[i + 1]!;
  // the drop is a cut in time (the breath → the wide): one frame of easing only, then hold the new frame
  const u = clamp((b - a.b) / (z.b - a.b));
  const e = z.b === DROP ? ease.inOutCubic(clamp((b - a.b) / (z.b - a.b))) : ease.inOutCubic(u);
  return { fx: mix(a.fx, z.fx, e), fy: mix(a.fy, z.fy, e), zoom: mix(a.zoom, z.zoom, e), tilt: mix(a.tilt, z.tilt, e) };
}

/** Engine camera for a Cam: centres the focus point. */
export function engineCamera(c: Cam): { x: number; y: number; zoom: number } {
  const t = (c.tilt * Math.PI) / 180;
  return { x: 960 + c.fx * PX, y: 540 + Math.cos(t) * c.fy * PX, zoom: c.zoom };
}

/** Screen position and scale of a ground point (metres), `h` px above the ground. */
export function project(c: Cam, mx: number, my: number, h = 0): { x: number; y: number; k: number; depth: number } {
  const t = (c.tilt * Math.PI) / 180;
  const cam = engineCamera(c);
  const X = 960 + mx * PX, Y = 540 + Math.cos(t) * my * PX - h, Z = Math.sin(t) * my * PX;
  const k = DIST0 / (DIST0 / c.zoom - Z);
  return { x: 960 + k * (X - cam.x), y: 540 + k * (Y - cam.y), k, depth: my };
}

// ── The ground textures ──────────────────────────────────────────────────────────────────────────
const M = 40; // margin around the perimeter, metres
const GW = (210 + 2 * M) * PX, GH = (150 + 2 * M) * PX;
const toCanvas = (p: readonly [number, number]): [number, number] => [(p[0] + 105 + M) * PX, (p[1] + 75 + M) * PX];

function groundTex(r: Renderer) {
  return r.textures.canvas('ground', GW, GH, (c) => {
    c.fillStyle = C.ground;
    c.fillRect(0, 0, GW, GH);
    // the street grid around the venue, faint
    c.strokeStyle = 'rgba(255,255,255,0.035)';
    c.lineWidth = 2;
    for (let x = 0; x < GW; x += 12 * PX) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, GH); c.stroke(); }
    for (let y = 0; y < GH; y += 12 * PX) { c.beginPath(); c.moveTo(0, y); c.lineTo(GW, y); c.stroke(); }
    // the venue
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
/** One zone's outline + a soft inner wash (white; tinted lime when it is lit). */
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
type Group = 'stay' | 'disc' | 'partner' | 'idle';
interface Person { home: [number, number]; group: Group; dest: [number, number]; go: number; dur: number; lane: number }
const MAIN: [number, number] = [-60, -37];
const DISC: [number, number] = [60, -39];
const PART: [number, number] = [62, 33];
const PATH_A: Array<[number, number]> = [[-46, -22], [-38, -4], [0, -3], [38, -4], [54, -22]];
const PATH_B: Array<[number, number]> = [[-44, -20], [-34, -3], [8, -2], [34, 4], [48, 20]];
const N = 250;
export const PEOPLE: Person[] = [];
for (let i = 0; i < N; i++) {
  const a = rnd(i, 1) * Math.PI * 2, rr = Math.sqrt(rnd(i, 2));
  const home: [number, number] = [MAIN[0] + Math.cos(a) * rr * 27, MAIN[1] + Math.sin(a) * rr * 13 + 3];
  const g: Group = i < 96 ? 'disc' : i < 156 ? 'partner' : 'stay';
  const da = rnd(i, 3) * Math.PI * 2, dr = Math.sqrt(rnd(i, 4));
  const dest: [number, number] = g === 'disc' ? [DISC[0] + Math.cos(da) * dr * 22, DISC[1] + Math.sin(da) * dr * 11 + 2] : [PART[0] + Math.cos(da) * dr * 15, PART[1] + Math.sin(da) * dr * 10];
  const go = g === 'disc' ? FLOW_A.from + rnd(i, 5) * FLOW_A.spread : PARTNER.from + rnd(i, 5) * PARTNER.spread;
  const [d0, d1] = g === 'disc' ? FLOW_A.dur : PARTNER.dur;
  PEOPLE.push({ home, group: g, dest, go, dur: d0 + rnd(i, 6) * (d1 - d0), lane: (rnd(i, 7) - 0.5) * 7 });
}
// the few who are already elsewhere: the empty places are almost empty, not dead
const IDLE: Array<[number, number]> = [[52, -36], [70, -30], [74, 40], [-70, 30], [-60, 45], [-78, 52], [4, 45], [-6, 52], [-70, -6], [30, -6]];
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
  const sway: [number, number] = [noise(t * 0.35, i * 1.7) * 0.9, noise(t * 0.3, i * 2.3 + 9) * 0.6];
  if (p.group === 'stay' || p.group === 'idle' || b < p.go) return [p.home[0] + sway[0], p.home[1] + sway[1]];
  const u = ease.inOutQuad(clamp((b - p.go) / p.dur));
  const path = p.group === 'disc' ? PATH_A : PATH_B;
  const full: Array<[number, number]> = [p.home, ...path.map(([x, y]) => [x, y + p.lane] as [number, number]), p.dest];
  const [x, y] = along(full, u);
  return [x + sway[0] * u, y + sway[1] * u];
}
/** How full a destination is, 0..1 (drives its glow). */
function arrived(group: Group, t: number): number {
  const b = beatsAt(t);
  let n = 0, all = 0;
  for (const p of PEOPLE) if (p.group === group) { all++; n += clamp((b - p.go) / p.dur); }
  return all ? n / all : 0;
}

// ── The trails: dashes drawn on the ground, on the beat ──────────────────────────────────────────
function drawTrail(r: Renderer, path: Array<[number, number]>, reveal: number, opacity: number): void {
  if (reveal <= 0 || opacity <= 0.01) return;
  const pts = path;
  let total = 0;
  const seg: number[] = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]); seg.push(l); total += l; }
  const step = 4.2, show = reveal * total;
  for (let d = 0; d < show; d += step) {
    const [x, y] = along(pts, d / total);
    const [x2, y2] = along(pts, Math.min(1, (d + 0.5) / total));
    const ang = Math.atan2(y2 - y, x2 - x);
    const head = clamp((show - d) / 10);
    r.quad({ color: C.lime, x: x * PX, y: y * PX, w: 2.3 * PX, h: 0.55 * PX, radius: 2, rotZ: ang, opacity: opacity * (0.35 + 0.65 * head) });
  }
}

// ── Sprites (REAL models, pitch/tools/chest-sprites/entry-map.tsx; 1024² frames) ─────────────────
const SPRITE = {
  stage: { url: '/media/map/stage.png', size: 215, ay: 0.836 },
  sponsor_stand: { url: '/media/map/sponsor_stand.png', size: 200, ay: 0.845 },
  prize_stand: { url: '/media/map/prize_stand.png', size: 180, ay: 0.80 },
  chest: { url: '/media/map/chest.png', size: 230, ay: 0.69 },
  beam: { url: '/media/map/beam-fade.png', size: 230 * 3.34 * 0.72, ay: 0.707 },
} as const;
const LANDMARKS: Array<{ kind: keyof typeof SPRITE; at: [number, number] }> = [
  { kind: 'stage', at: [-60, -60] },
  { kind: 'stage', at: [60, -60] },
  { kind: 'sponsor_stand', at: [76, 22] },
  { kind: 'prize_stand', at: [0, 40] },
];
const PARTNER_CHEST: [number, number] = [57.2, 40.2];
const LABELS: Array<{ key: string; at: [number, number] }> = [
  { key: 'main-stage', at: [-60, -18] }, { key: 'discovery-stage', at: [60, -18] }, { key: 'sponsor-corner', at: [62, 58] },
  { key: 'chill-zone', at: [-62, 58] }, { key: 'prize-point', at: [0, 62] }, { key: 'central-alley', at: [-66, -3] }, { key: 'backstage', at: [0, -48] },
];

export interface MapLook { dim: number; lit: { disc: number; partner: number }; beams: { disc: number; partner: number }; beamGain: number; labels: number }

/** Everything on the ground and standing on it, far to near. */
export function drawMap(r: Renderer, t: number, cam: Cam, look: MapLook): void {
  const b = beatsAt(t);
  const tilt = (cam.tilt * Math.PI) / 180;
  const dim = look.dim;

  // the ground plane, in the engine's 3D
  r.group({ x: 960, y: 540, rotX: tilt }, () => {
    r.quad({ color: C.space, x: 0, y: 0, w: GW * 3, h: GH * 3, brightness: dim });
    r.quad({ tex: groundTex(r), x: 0, y: 0, w: GW, h: GH, brightness: dim });
    // the main stage's warm glow, breathing with the bars (smooth, never a jump)
    const breathe = 0.85 + 0.15 * Math.cos(((b % 4) / 4) * Math.PI * 2);
    r.quad({ tex: glowTex(r), x: MAIN[0] * PX, y: (MAIN[1] - 4) * PX, w: 95 * PX, h: 55 * PX, blend: 'add', tint: C.warm, tintMix: 1, opacity: 0.5 * breathe * dim });
    // the lit zones
    if (look.lit.disc > 0.01) r.quad({ tex: zoneLitTex(r, 'discovery-stage'), x: 0, y: 0, w: GW, h: GH, blend: 'add', tint: C.lime, tintMix: 1, opacity: 0.85 * look.lit.disc * dim });
    if (look.lit.partner > 0.01) r.quad({ tex: zoneLitTex(r, 'sponsor-corner'), x: 0, y: 0, w: GW, h: GH, blend: 'add', tint: C.lime, tintMix: 1, opacity: 0.85 * look.lit.partner * dim });
    // the destinations glow as they fill
    const fa = arrived('disc', t), fb = arrived('partner', t);
    if (fa > 0.01) r.quad({ tex: glowTex(r), x: DISC[0] * PX, y: (DISC[1] - 3) * PX, w: 80 * PX, h: 46 * PX, blend: 'add', tint: C.warm, tintMix: 1, opacity: 0.5 * fa * dim });
    const standGlow = fb + 0.6 * bump(t, PARTNER.fill[0], PARTNER.fill[1]);
    if (standGlow > 0.01) r.quad({ tex: glowTex(r), x: PART[0] * PX, y: PART[1] * PX, w: 62 * PX, h: 44 * PX, blend: 'add', tint: C.gold, tintMix: 1, opacity: 0.42 * Math.min(1.3, standGlow) * dim });
    // the trails, drawn on the beat as the crowd sets off
    const ta = prog(t, DROP + 0.25, DROP + 2.25, ease.outCubic), tb = prog(t, PARTNER.from - 0.25, PARTNER.from + 1.75, ease.outCubic);
    const fadeA = 1 - 0.6 * prog(t, 34, 36), fadeB = 1 - 0.6 * prog(t, 41, 43);
    drawTrail(r, [MAIN, ...PATH_A, DISC], ta, fadeA * dim);
    drawTrail(r, [MAIN, ...PATH_B, PART], tb, fadeB * dim);
  });

  // what stands on the ground, sorted far → near
  const items: Array<{ d: number; draw: () => void }> = [];
  for (const L of LANDMARKS) {
    const p = project(cam, L.at[0], L.at[1]);
    const s = SPRITE[L.kind];
    items.push({ d: L.at[1], draw: () => r.image(s.url, { x: p.x, y: p.y, w: s.size * p.k, h: s.size * p.k, ay: s.ay, brightness: dim, screen: true }) });
  }
  // the stage lights flash on the bar (the main stage only; the small stage is dark until the drop)
  const flash = Math.max(...[0, 2, 4, 8, 12].map((x) => Math.exp(-Math.max(0, b - x) * 3) * (b >= x ? 1 : 0)));
  {
    const p = project(cam, -60, -60, 60);
    r.quad({ tex: glowTex(r), x: p.x, y: p.y, w: 260 * p.k, h: 200 * p.k, blend: 'add', tint: C.warm, tintMix: 1, opacity: (0.25 + 0.3 * flash) * dim, screen: true });
  }
  const gain = look.beamGain;
  const chest = (at: [number, number], on: number, d: number) => {
    if (on <= 0.001) return;
    const p = project(cam, at[0], at[1]);
    items.push({
      d,
      draw: () => {
        const grow = ease.outBack(clamp(on * 1.4));
        r.image(SPRITE.beam.url, { x: p.x, y: p.y, w: SPRITE.beam.size * p.k, h: SPRITE.beam.size * p.k, ay: SPRITE.beam.ay, scaleY: Math.max(0.001, ease.outCubic(on)), opacity: 0.6 * gain * Math.min(1, on * 2) * dim, blend: 'add', screen: true });
        r.quad({ tex: glowTex(r), x: p.x, y: p.y - 10 * p.k, w: 160 * p.k, h: 90 * p.k, blend: 'add', tint: C.lime, tintMix: 1, opacity: 0.6 * Math.min(1, on * 2) * dim, screen: true });
        r.image(SPRITE.chest.url, { x: p.x, y: p.y, w: SPRITE.chest.size * p.k, h: SPRITE.chest.size * p.k, ay: SPRITE.chest.ay, scale: Math.max(0.01, grow), opacity: Math.min(1, on * 3), brightness: dim, screen: true });
      },
    });
  };
  chest(PLACED as [number, number], look.beams.disc, PLACED[1]);
  chest(PARTNER_CHEST, look.beams.partner, PARTNER_CHEST[1]);

  PEOPLE.forEach((pp, i) => {
    const [x, y] = personAt(pp, i, t);
    const p = project(cam, x, y);
    const moving = pp.group !== 'stay' && pp.group !== 'idle' && b > pp.go && b < pp.go + pp.dur;
    const bob = moving ? Math.abs(Math.sin((t * 7 + i) * 1.3)) * 1.6 : 0;
    const warmth = pp.group === 'idle' ? 0.55 : 1;
    items.push({ d: y, draw: () => r.quad({ color: C.person, x: p.x, y: p.y - bob * p.k, w: 5.5 * p.k, h: 13 * p.k, ay: 1, radius: 2.75 * p.k, brightness: warmth * dim, screen: true }) });
  });
  items.sort((a, z) => a.d - z.d).forEach((it) => it.draw());

  // zone labels, upright, small; the lit ones turn lime
  if (look.labels > 0.01) {
    for (const L of LABELS) {
      const z = ZONES.find((q) => q.key === L.key)!;
      const p = project(cam, L.at[0], L.at[1]);
      const lit = L.key === 'discovery-stage' ? look.lit.disc : L.key === 'sponsor-corner' ? look.lit.partner : 0;
      const col = lit > 0.5 ? C.lime : z.kind === 'Forbidden' ? '#d07a7d' : '#9aa0aa';
      r.text(mono(Math.max(9, 15 * p.k), col), z.label, { x: p.x, y: p.y, anchor: 'baseline-center', opacity: look.labels * dim, screen: true });
    }
  }
}

