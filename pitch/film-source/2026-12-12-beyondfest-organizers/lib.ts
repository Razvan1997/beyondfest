/**
 * The film's toolkit: palette (BeyondFest: graphite + lime on ONE thing per frame, gold for wealth), fonts (Inter +
 * JetBrains Mono), time on the beat, the few drawn textures.
 */
import { clamp, ease, type Renderer, type TextStyle } from '../../engine';
import { BEAT, sec } from './beat';

export const C = {
  space: '#07080b',
  ground: '#0c0e12',
  zone: '#141820',
  zoneLine: '#2a313c',
  text: '#edeff3',
  muted: '#8e9097',
  lime: '#cdf551',
  gold: '#ffd43b',
  warm: '#ffb768',
  person: '#ffe6c2',
  forbid: '#e5484d',
} as const;

export const FONTS = [
  { family: 'Inter', url: '/fonts/Inter-latin.woff2' },
  { family: 'JetBrains Mono', url: '/fonts/JetBrainsMono-600-latin.woff2', weight: '600' },
] as const;

export const display = (size: number, color: string = C.text, weight = 800): TextStyle => ({ family: 'Inter', weight, size, color, tracking: -0.04 });
export const mono = (size: number, color: string = C.muted): TextStyle => ({ family: 'JetBrains Mono', weight: 600, size, color, tracking: 0.16, upper: true });

export const since = (t: number, b: number): number => t - sec(b);
/** 0 → 1 from beat b0 to beat b1, eased. */
export const prog = (t: number, b0: number, b1: number, e: (x: number) => number = ease.inOutCubic): number =>
  e(clamp((t - sec(b0)) / ((b1 - b0) * BEAT)));
/** An impact at beat b: 0 before, 1 after two frames (the attack lasts 2 frames, never a jump), then decays. */
export function hit(t: number, b: number, len = 0.35): number {
  const a = since(t, b);
  if (a < 0) return 0;
  return Math.min(1, a / 0.033) * Math.exp(-a / len);
}
/** A smooth bump 0 → 1 → 0 between beats b0 and b1. */
export function bump(t: number, b0: number, b1: number): number {
  const u = clamp((t - sec(b0)) / ((b1 - b0) * BEAT));
  return Math.sin(u * Math.PI);
}
/** A deterministic 0..1 random for index i and seed s. */
export function rnd(i: number, s = 0): number {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** A soft round glow (white; tint it). */
export function glowTex(r: Renderer) {
  const s = 256;
  return r.textures.canvas('glow', s, s, (c) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
  });
}
/** A rounded outline, for the control the organizer is about to press (white; tint it). */
export function ringTex(r: Renderer, w: number, h: number, radius = 12) {
  const pad = 14, cw = Math.ceil(w + pad * 2), ch = Math.ceil(h + pad * 2);
  return r.textures.canvas(`ring:${cw}x${ch}:${radius}`, cw, ch, (c) => {
    c.strokeStyle = '#ffffff';
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(pad, pad, w, h, radius);
    c.stroke();
  });
}
