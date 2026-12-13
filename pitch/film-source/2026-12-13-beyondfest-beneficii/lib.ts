/**
 * The film's toolkit: palette (graphite + lime, gold for the rewards, violet for the third wipe), the fonts with
 * Romanian diacritics, time on the beat, the drawn textures.
 * FONTS: the house 'latin' subsets lack ă ș ț (U+0103, U+0219, U+021B), so the film registers its own families
 * (InterRO, MonoRO) from @fontsource-variable, latin + latin-ext with unicode-range (main.ts → loadRomanianFonts).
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
  violet: '#9b8cff',
  warm: '#ffb768',
  person: '#ffe6c2',
  stamp: '#ff5a5f',
} as const;

const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const LATIN_EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+2C60-2C7F, U+A720-A7FF';
/** Registers InterRO and MonoRO (variable weight) and resolves when all four faces are loaded. */
export function loadRomanianFonts(): Promise<unknown> {
  const faces = [
    new FontFace('InterRO', 'url(/media/fonts/inter-latin-wght-normal.woff2)', { weight: '100 900', unicodeRange: LATIN }),
    new FontFace('InterRO', 'url(/media/fonts/inter-latin-ext-wght-normal.woff2)', { weight: '100 900', unicodeRange: LATIN_EXT }),
    new FontFace('MonoRO', 'url(/media/fonts/jetbrains-mono-latin-wght-normal.woff2)', { weight: '100 800', unicodeRange: LATIN }),
    new FontFace('MonoRO', 'url(/media/fonts/jetbrains-mono-latin-ext-wght-normal.woff2)', { weight: '100 800', unicodeRange: LATIN_EXT }),
  ];
  for (const f of faces) document.fonts.add(f);
  return Promise.all(faces.map((f) => f.load()));
}

export const display = (size: number, color: string = C.text, weight = 800): TextStyle => ({ family: 'InterRO', weight, size, color, tracking: -0.04 });
export const mono = (size: number, color: string = C.muted, weight = 600): TextStyle => ({ family: 'MonoRO', weight, size, color, tracking: 0.14, upper: true });

export const since = (t: number, b: number): number => t - sec(b);
/** 0 → 1 from beat b0 to beat b1, eased. */
export const prog = (t: number, b0: number, b1: number, e: (x: number) => number = ease.inOutCubic): number =>
  e(clamp((t - sec(b0)) / ((b1 - b0) * BEAT)));
/** An impact at beat b: 0 before, 1 after two frames (never a jump), then decays. */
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
/** A rounded outline (white; tint it). */
export function ringTex(r: Renderer, w: number, h: number, radius = 12, line = 4) {
  const pad = 14, cw = Math.ceil(w + pad * 2), ch = Math.ceil(h + pad * 2);
  return r.textures.canvas(`ring:${cw}x${ch}:${radius}:${line}`, cw, ch, (c) => {
    c.strokeStyle = '#ffffff';
    c.lineWidth = line;
    c.beginPath();
    c.roundRect(pad, pad, w, h, radius);
    c.stroke();
  });
}
