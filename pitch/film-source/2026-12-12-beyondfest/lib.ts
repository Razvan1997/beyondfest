/**
 * The film's toolkit: palette (BeyondFest: graphite + lime on ONE thing per frame, gold for wealth), fonts (Inter +
 * JetBrains Mono), time on the beat, the media and the few drawn textures.
 * World space = the frame's pixels (1920×1080) at the default camera, y down, z toward the viewer.
 */
import { clamp, ease, type Renderer, type TextStyle } from '../../engine';
import { BEAT, sec } from './beat';

export const W = 1920, H = 1080;

export const C = {
  space: '#08090c',
  deep: '#0e0f13',
  surface: '#15171d',
  surface2: '#1e2026',
  text: '#edeff3',
  muted: '#8e9097',
  lime: '#cdf551',
  gold: '#ffd43b',
  warn: '#e0a800',
  white: '#ffffff',
  cyan: '#38d9a9',
} as const;

export const FONTS = [
  { family: 'Inter', url: '/fonts/Inter-latin.woff2' },
  { family: 'JetBrains Mono', url: '/fonts/JetBrainsMono-600-latin.woff2', weight: '600' },
] as const;

export const display = (size: number, color: string = C.text, weight = 800): TextStyle => ({ family: 'Inter', weight, size, color, tracking: -0.04 });
export const mono = (size: number, color: string = C.muted): TextStyle => ({ family: 'JetBrains Mono', weight: 600, size, color, tracking: 0.16, upper: true });

// ── Time ────────────────────────────────────────────────────────────────────────────────────────
export const since = (t: number, b: number): number => t - sec(b);
/** 0 → 1 from beat b0 to beat b1, eased. */
export const prog = (t: number, b0: number, b1: number, e: (x: number) => number = ease.inOutCubic): number =>
  e(clamp((t - sec(b0)) / ((b1 - b0) * BEAT)));
/** An impact at beat b: 0 before it, 1 after two frames (never a jump: the attack lasts 2 frames), then decays. */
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

// ── Media ───────────────────────────────────────────────────────────────────────────────────────
export const ui = (name: string): string => `/media/ui/${name}.png`;
export const chestSprite = (deg: number): string => `/media/chest/lid-${String(deg).padStart(3, '0')}.png`;
/** The captured lid angles (pitch/tools/chest-sprites/capture.mjs). */
export const LID_ANGLES = [0, 3, 6, 9, 12, 15, 18, 22, 26, 30, 36, 44, 54, 66, 80, 95, 110] as const;
/** The nearest captured angle (a sprite per frame; the lid moves fast enough that 3–15° steps read as motion). */
export function nearestLid(deg: number): number {
  let best: number = LID_ANGLES[0];
  for (const a of LID_ANGLES) if (Math.abs(a - deg) < Math.abs(best - deg)) best = a;
  return best;
}

// ── Drawn textures ──────────────────────────────────────────────────────────────────────────────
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
/** A vertical beam: bright at the bottom, fading up; soft at the sides. */
export function beamTex(r: Renderer) {
  const w = 128, h = 512;
  return r.textures.canvas('beam', w, h, (c) => {
    for (let y = 0; y < h; y++) {
      const v = Math.pow(1 - y / h, 0.0) * Math.pow(y / h, 1.6);
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${v.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, y, w, 1);
    }
  });
}
/** A rounded outline, for the control the organizer is about to press. */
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
/** A happy closed eye (an upside-down U), white stroke. */
export function arcEyeTex(r: Renderer) {
  const s = 128;
  return r.textures.canvas('arc-eye', s, s, (c) => {
    c.strokeStyle = '#ffffff';
    c.lineWidth = 16;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(s / 2, s * 0.72, s * 0.32, Math.PI * 1.05, Math.PI * 1.95);
    c.stroke();
  });
}
/** A mouth on the lock plate: kind 'smile' | 'o' | 'flat' | 'frown' | 'grin'. Dark, drawn on the gold plate. */
export function mouthTex(r: Renderer, kind: 'smile' | 'o' | 'flat' | 'frown' | 'grin') {
  const s = 128;
  return r.textures.canvas(`mouth:${kind}`, s, s, (c) => {
    c.fillStyle = '#17150c';
    c.strokeStyle = '#17150c';
    c.lineCap = 'round';
    c.lineWidth = 13;
    c.beginPath();
    if (kind === 'o') { c.ellipse(s / 2, s / 2, 26, 32, 0, 0, Math.PI * 2); c.fill(); return; }
    if (kind === 'grin') {
      c.moveTo(s * 0.2, s * 0.4); c.quadraticCurveTo(s / 2, s * 0.95, s * 0.8, s * 0.4); c.closePath(); c.fill();
      c.fillStyle = '#ff7b9c'; c.beginPath(); c.ellipse(s / 2, s * 0.66, 15, 9, 0, 0, Math.PI * 2); c.fill();
      return;
    }
    if (kind === 'smile') { c.arc(s / 2, s * 0.32, s * 0.3, Math.PI * 0.2, Math.PI * 0.8); c.stroke(); return; }
    if (kind === 'frown') { c.arc(s / 2, s * 0.85, s * 0.28, Math.PI * 1.22, Math.PI * 1.78); c.stroke(); return; }
    c.moveTo(s * 0.3, s / 2); c.lineTo(s * 0.7, s / 2); c.stroke();
  });
}
/** A speech bubble with a tail at the bottom left, white, for the chest's few words. */
export function bubbleTex(r: Renderer, w: number, h: number) {
  const pad = 24, cw = w + pad * 2, ch = h + pad * 2 + 30;
  return r.textures.canvas(`bubble:${w}x${h}`, cw, ch, (c) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.roundRect(pad, pad, w, h, Math.min(28, h / 2));
    c.fill();
    c.beginPath();
    c.moveTo(pad + 34, pad + h - 2);
    c.lineTo(pad + 20, pad + h + 28);
    c.lineTo(pad + 70, pad + h - 2);
    c.closePath();
    c.fill();
  });
}
/** A floor: a dark ellipse of light under the scene. */
export function floorTex(r: Renderer) {
  const w = 512, h = 256;
  return r.textures.canvas('floor', w, h, (c) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.setTransform(1, 0, 0, 0.5, 0, h / 4);
    c.fillStyle = g;
    c.fillRect(0, 0, w, w);
  });
}
/** A deterministic 0..1 random for index i and seed s. */
export function rnd(i: number, s = 0): number {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
