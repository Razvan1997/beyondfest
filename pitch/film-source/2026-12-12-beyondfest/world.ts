/**
 * THE WORLD (drawn): night at the festival. The small Discovery Stage on the left, empty; Main Stage far right in its
 * own light, with its crowd. The walkers are the app's own map figure (client/public/models/markers/me.png).
 */
import { clamp, ease, type Renderer } from '../../engine';
import { BEAT, CROWD, sec } from './beat';
import { C, beamTex, glowTex, mono, rnd } from './lib';

export function skyTex(r: Renderer) {
  return r.textures.canvas('sky', 4, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0a0d18');
    g.addColorStop(0.55, '#0b0d14');
    g.addColorStop(1, '#07080b');
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 256);
  });
}

/** How far the far crowd has left Main Stage (0 → 1). */
const left = (t: number): number => clamp((t - sec(CROWD.from)) / ((CROWD.arrive - CROWD.from) * BEAT));

export function drawBackdrop(r: Renderer, t: number, o: { stageLights?: number; mainStage?: boolean } = {}): void {
  r.quad({ tex: skyTex(r), x: 960, y: 540, w: 2400, h: 1400 });
  // Main Stage: its light, its beams, its crowd
  r.quad({ tex: glowTex(r), x: 1650, y: 420, w: 1300, h: 760, opacity: 0.32, blend: 'add', tint: '#a33cff', tintMix: 1 });
  r.quad({ tex: glowTex(r), x: 1480, y: 330, w: 900, h: 560, opacity: 0.18, blend: 'add', tint: '#38d9a9', tintMix: 1 });
  for (let i = 0; i < 4; i++) {
    const a = Math.sin(t * (0.9 + i * 0.23) + i * 1.7) * 0.35 + (i - 1.5) * 0.18;
    r.quad({ tex: beamTex(r), x: 1560 + i * 80, y: 560, w: 120, h: 760, ax: 0.5, ay: 1, rotZ: a, opacity: 0.16, blend: 'add', tint: i % 2 ? '#b197fc' : '#7de3ff', tintMix: 1 });
  }
  if (o.mainStage !== false) {
  r.quad({ color: '#121319', x: 1680, y: 540, w: 420, h: 46 });
  r.quad({ color: '#1b1d24', x: 1680, y: 516, w: 420, h: 6 });
  }
  if (o.mainStage !== false) r.text({ ...mono(17, '#a7a9b0') }, 'MAIN STAGE', { x: 1680, y: 486, anchor: 'baseline-center', opacity: 0.85 });
  const gone = left(t);
  for (let i = 0; i < 110; i++) {
    const x = 1440 + rnd(i, 1) * 470, y = 570 + rnd(i, 2) * 40;
    const s = 9 + rnd(i, 3) * 6;
    const bob = Math.abs(Math.sin(t * 7.8 + i)) * 3; // they dance on the beat (~2 Hz × 2)
    const out = clamp(gone * 1.4 - rnd(i, 4) * 0.4);
    if (out >= 1) continue;
    r.quad({ color: '#07080b', x: x - out * 120, y: y - bob, w: s, h: s * 1.6, radius: s / 2, opacity: 1 - out });
  }

  // the floor
  r.quad({ color: '#0a0b0f', x: 960, y: 880, w: 2400, h: 400 });
  // Discovery Stage: small, empty
  const lights = o.stageLights ?? 0;
  r.quad({ color: '#191b22', x: 760, y: 676, w: 820, h: 54, radius: 4 });
  r.quad({ color: '#23262e', x: 760, y: 652, w: 820, h: 6 });
  r.quad({ color: '#1d2028', x: 380, y: 480, w: 12, h: 330 });
  r.quad({ color: '#1d2028', x: 1140, y: 480, w: 12, h: 330 });
  r.quad({ color: '#1d2028', x: 760, y: 318, w: 772, h: 12 });
  r.text({ ...mono(19, '#9a9ca3') }, 'DISCOVERY STAGE', { x: 760, y: 300, anchor: 'baseline-center' });
  for (let i = 0; i < 7; i++) {
    const bx = 440 + i * 106;
    r.quad({ color: lights > 0.5 ? '#fff1c2' : '#3a3d45', x: bx, y: 334, w: 10, h: 10, radius: 5 });
    if (lights > 0.01) r.quad({ tex: glowTex(r), x: bx, y: 340, w: 180, h: 180, opacity: 0.4 * lights, blend: 'add', tint: '#ffd98a', tintMix: 1 });
  }
  if (lights > 0.01) r.quad({ tex: glowTex(r), x: 760, y: 560, w: 1300, h: 600, opacity: 0.16 * lights, blend: 'add', tint: '#ffd98a', tintMix: 1 });
}

export interface Walker { x: number; y: number; size: number; me: boolean; hop: number }

/** The festival-goers who walk from Main Stage to the chest (their positions at time t; empty before they start). */
export function walkers(t: number): Walker[] {
  const out: Walker[] = [];
  const N = 30;
  for (let i = 0; i < N; i++) {
    const start = sec(CROWD.from) + rnd(i, 7) * 1.0;
    const dur = 1.25 + rnd(i, 8) * 0.25;
    const u = clamp((t - start) / dur);
    if (t < start) continue;
    // where they end: around the chest, never in front of its face
    const side = i % 3;
    let ex: number, ey: number;
    if (side === 0) { ex = 300 + rnd(i, 9) * 250; ey = 740 + rnd(i, 10) * 230; }
    else if (side === 1) { ex = 1050 + rnd(i, 9) * 330; ey = 740 + rnd(i, 10) * 230; }
    else { ex = 420 + rnd(i, 9) * 700; ey = 700 + rnd(i, 10) * 26; }
    const me = i === 4;
    if (me) { ex = 1150; ey = 930; }
    const sx = 1480 + rnd(i, 11) * 400, sy = 600 + rnd(i, 12) * 30;
    const e = ease.outCubic(u);
    const x = sx + (ex - sx) * e;
    const y = sy + (ey - sy) * e;
    const walk = u < 1 ? Math.abs(Math.sin(u * Math.PI * 5)) * 10 : 0;
    const size = 60 + (y - 600) * 0.36;
    out.push({ x, y: y - walk, size, me, hop: 0 });
  }
  return out;
}

export function drawWalker(r: Renderer, w: Walker, dim = 1): void {
  r.quad({ tex: glowTex(r), x: w.x, y: w.y + 2, w: w.size * 0.8, h: w.size * 0.2, opacity: 0.5 * dim, tint: '#000000', tintMix: 1 });
  r.image('/media/chest/me.png', { x: w.x, y: w.y, w: w.size, h: w.size, ay: 0.86, saturation: w.me ? 1 : 0.32, brightness: (w.me ? 1 : 0.8) * dim });
}
