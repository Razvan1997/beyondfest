/**
 * THE FILM, beat by beat (README.md has the story). One draw(r, t): the map is always there; the organizer's console
 * (real captures), the festival-goer's phone (real /play screens) and the big words come over it on their beats.
 */
import { clamp, ease, shake, type Renderer } from '../../engine';
import { BREATH, CONSOLE, DROP, EMPTY, END, PARTNER, PHONE1, PHONE2, WORDS, beatsAt } from './beat';
import { C, bump, display, glowTex, hit, mono, prog, ringTex } from './lib';
import { camAt, drawMap, engineCamera } from './map';

// ── The organizer's console: real 1920×1080 captures (dsf 2) shown as floating windows ──────────
type Rect = { x: number; y: number; w: number; h: number };
const FULL: Rect = { x: 0, y: 0, w: 1920, h: 1080 };
const MAPCROP: Rect = { x: 560, y: 0, w: 1360, h: 765 };
const GMCROP: Rect = { x: 316, y: 36, w: 1214, h: 928 };
const STRIP: Rect = { x: 405, y: 1008, w: 1110, h: 54 };
// boxes in CSS px, from console/rects.json (organizers.mjs)
const R = {
  publish: { x: 1781.9, y: 56.5, w: 82.6, h: 36 },
  demoBadge: { x: 608.6, y: 63, w: 224.2, h: 24 },
  approve: { x: 903, y: 911.6, w: 158.8, h: 44 },
};
const lerpRect = (a: Rect, b: Rect, k: number): Rect => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k });
const uvOf = (c: Rect): [number, number, number, number] => [c.x / 1920, c.y / 1080, (c.x + c.w) / 1920, (c.y + c.h) / 1080];

interface Win { cx: number; cy: number; w: number; h: number }
function windowFrame(r: Renderer, win: Win, opacity: number, blur: number, scale = 1): void {
  r.quad({ color: '#2a2e37', x: win.cx, y: win.cy, w: (win.w + 4) * scale, h: (win.h + 4) * scale, radius: 18 * scale, opacity, blur, screen: true, shadow: { blur: 60, opacity: 0.7 * opacity, y: 26 } });
}
function shotIn(r: Renderer, url: string, crop: Rect, win: Win, opacity: number, blur: number, scale = 1, brightness = 1): void {
  if (opacity <= 0.005) return;
  r.image(url, { x: win.cx, y: win.cy, w: win.w * scale, h: win.h * scale, uv: uvOf(crop), radius: 16 * scale, opacity, blur, brightness, screen: true });
}
/** A lime ring around a CSS box of the capture, inside the window; `press` shrinks it as the click lands. */
function ring(r: Renderer, box: Rect, crop: Rect, win: Win, on: number, press = 0): void {
  if (on <= 0.01) return;
  const sx = win.w / crop.w, sy = win.h / crop.h;
  const x = win.cx - win.w / 2 + (box.x + box.w / 2 - crop.x) * sx;
  const y = win.cy - win.h / 2 + (box.y + box.h / 2 - crop.y) * sy;
  const w = box.w * sx + 16, h = box.h * sy + 14;
  const grow = 1 + 0.25 * (1 - ease.outCubic(on)) - 0.06 * press;
  r.quad({ tex: ringTex(r, w, h, 10), x, y, w: w + 28, h: h + 28, scale: grow, tint: C.lime, tintMix: 1, opacity: Math.min(1, on * 1.5), screen: true });
  if (press > 0.01) r.quad({ tex: glowTex(r), x, y, w: w * 1.6, h: h * 2.4, blend: 'add', tint: C.lime, tintMix: 1, opacity: 0.45 * press, screen: true });
}
function drawConsole(r: Renderer, t: number): void {
  const b = beatsAt(t);
  if (b < CONSOLE.in || b > CONSOLE.gone) return;
  const out = prog(t, CONSOLE.out, CONSOLE.gone, ease.inCubic);
  // window 1: placing the partner chest in the Discovery Stage, then «Publică»
  const in1 = prog(t, CONSOLE.in, CONSOLE.in + 0.9, ease.outCubic);
  const back1 = prog(t, CONSOLE.gmIn, CONSOLE.gmIn + 0.9, ease.inOutCubic);
  const w1: Win = { cx: 1150 - 330 * back1, cy: 650 + (1 - in1) * 120 - 40 * back1 + 160 * out, w: 1120, h: 630 };
  const s1 = 1 - 0.18 * back1;
  // pushed back, the first window stays opaque and darkens (a see-through window let the map's crowd show through it)
  const o1 = in1 * (1 - out);
  const br1 = 1 - 0.6 * back1;
  const zoom1 = prog(t, CONSOLE.draft, CONSOLE.draft + 0.9, ease.inOutCubic);
  const crop1 = lerpRect(FULL, MAPCROP, zoom1);
  const blur1 = (1 - in1) * 3;
  windowFrame(r, w1, o1, blur1, s1);
  const draft = prog(t, CONSOLE.draft, CONSOLE.draft + 0.35);
  const pub = prog(t, CONSOLE.published, CONSOLE.published + 0.3);
  shotIn(r, '/media/console/place-1-armed.png', crop1, w1, o1, blur1, s1, br1);
  shotIn(r, '/media/console/place-2-draft.png', crop1, w1, o1 * draft, blur1, s1, br1);
  shotIn(r, '/media/console/place-3-published.png', crop1, w1, o1 * pub, blur1, s1, br1);
  if (b < CONSOLE.gmIn) ring(r, R.publish, crop1, w1, prog(t, CONSOLE.ringPublish, CONSOLE.ringPublish + 0.35) * (1 - prog(t, CONSOLE.published + 0.5, CONSOLE.published + 0.9)), hit(t, CONSOLE.published, 0.25));
  // window 2: the Game Master, demo badge, S1 validated, «Aprobă și publică»
  if (b >= CONSOLE.gmIn) {
    const in2 = prog(t, CONSOLE.gmIn, CONSOLE.gmIn + 0.9, ease.outCubic);
    const w2: Win = { cx: 1240, cy: 610 + (1 - in2) * 120 + 160 * out, w: 820, h: 820 * (GMCROP.h / GMCROP.w) };
    const o2 = in2 * (1 - out);
    const blur2 = (1 - in2) * 3;
    windowFrame(r, w2, o2, blur2);
    shotIn(r, '/media/console/gm-3-draft.png', GMCROP, w2, o2, blur2);
    ring(r, R.demoBadge, GMCROP, w2, prog(t, CONSOLE.ringBadge, CONSOLE.ringBadge + 0.35) * (1 - prog(t, CONSOLE.ringApprove - 0.6, CONSOLE.ringApprove - 0.2)) * (1 - out));
    ring(r, R.approve, GMCROP, w2, prog(t, CONSOLE.ringApprove, CONSOLE.ringApprove + 0.35) * (1 - out), hit(t, CONSOLE.click, 0.25));
    // the decision, as the app writes it (gm-4-approved.png: «Drafturi decise · Aprobat și publicat»)
    const st = prog(t, CONSOLE.approved, CONSOLE.approved + 0.5, ease.outCubic);
    if (st > 0.01) {
      const ws: Win = { cx: w2.cx, cy: w2.cy + w2.h / 2 + 44 + (1 - st) * 20, w: 820, h: 820 * (STRIP.h / STRIP.w) };
      windowFrame(r, ws, st * (1 - out), (1 - st) * 2);
      shotIn(r, '/media/console/gm-4-approved.png', STRIP, ws, st * (1 - out), (1 - st) * 2);
    }
  }
  // the caption over the windows: what they are
  const cap = prog(t, CONSOLE.in + 0.4, CONSOLE.in + 1.0) * (1 - out);
  if (cap > 0.01) r.text(mono(17, '#a9abb2'), 'Organizer console · real screens', { x: 1700, y: 270, anchor: 'baseline-right', opacity: cap, screen: true });
}

// ── The festival-goer's phone: real /play screens in a drawn phone ──────────────────────────────
const PHONE = { w: 390, h: 844 };
function drawPhone(r: Renderer, t: number, ph: typeof PHONE1, x: number): void {
  const b = beatsAt(t);
  if (b < ph.in || b > ph.out + 0.6) return;
  const rise = prog(t, ph.in, ph.in + 0.8, ease.outCubic);
  const out = prog(t, ph.out, ph.out + 0.55, ease.inCubic);
  const y = 560 + (1 - rise) * 260 + out * 1000;
  const blur = (1 - rise) * 3;
  // the phone fades as it drops away: at full opacity its motion-blur subframes stack as visible streaks (frames 1020, 1260)
  const op = rise * (1 - out);
  const s = 0.86;
  let cur = 0;
  ph.screens.forEach((sc, i) => { if (b >= sc.at) cur = i; });
  const mixIn = clamp((b - ph.screens[cur]!.at) / 0.3);
  r.group({ x, y, scale: s, rotZ: (1 - rise) * 0.06 }, () => {
    r.quad({ color: '#2b2e36', x: 0, y: 0, w: PHONE.w + 30, h: PHONE.h + 30, radius: 62, opacity: op, blur, screen: true, shadow: { blur: 70, opacity: 0.75 * op, y: 30 } });
    r.quad({ color: '#0d0e12', x: 0, y: 0, w: PHONE.w + 22, h: PHONE.h + 22, radius: 58, opacity: op, blur, screen: true });
    if (cur > 0 && mixIn < 1) r.image(`/media/phone/${ph.screens[cur - 1]!.name}.png`, { x: 0, y: 0, w: PHONE.w, h: PHONE.h, radius: 48, opacity: op, blur, screen: true });
    r.image(`/media/phone/${ph.screens[cur]!.name}.png`, { x: 0, y: 0, w: PHONE.w, h: PHONE.h, radius: 48, opacity: op * (cur > 0 ? ease.inOutCubic(mixIn) : 1), blur, screen: true });
  });
  void bump;
}

// ── The big words ───────────────────────────────────────────────────────────────────────────────
function drawWords(r: Renderer, t: number): void {
  const b = beatsAt(t);
  for (const w of WORDS) {
    if (b < w.at - 0.01 || b > w.out + 0.3) continue;
    const size = w.size ?? 84;
    const x0 = 112, y0 = 168;
    w.lines.forEach((line, i) => {
      const a = w.at + i * 0.25;
      const u = clamp((b - a) / 0.55);
      if (u <= 0) return;
      const e = ease.outCubic(u);
      const out = clamp((b - w.out) / 0.3);
      r.text(display(size, C.text), line, { x: x0, y: y0 + i * size * 1.08 + (1 - e) * 30, opacity: e * (1 - out), blur: (1 - e) * 2.5, screen: true, shadow: { blur: 30, opacity: 0.55 * e * (1 - out) } });
    });
  }
}

/** The honesty label (owner's rule): the crowd and the moves are drawn; the screens and the 3D models are real. */
function label(r: Renderer, opacity: number): void {
  if (opacity <= 0.01) return;
  r.text({ family: 'JetBrains Mono', weight: 600, size: 17, color: '#a9abb2', tracking: 0.04 }, 'Illustration · real app screens, zones & 3D models', { x: 1880, y: 1046, anchor: 'baseline-right', opacity, screen: true });
}

// ── The end: the logo and the line ──────────────────────────────────────────────────────────────
function drawEnd(r: Renderer, t: number): void {
  const logo = prog(t, END.logo, END.logo + 0.8, ease.outCubic);
  if (logo > 0) {
    const st = display(124, C.text);
    const y = 250 + (1 - logo) * 26;
    const tex = r.text(st, 'BeyondFest', { x: 960 - 18, y, anchor: 'baseline-center', opacity: logo, blur: (1 - logo) * 3, screen: true });
    r.text(display(124, C.lime), '.', { x: 960 - 18 + (tex.lw - tex.pad * 2) / 2 + 4, y, opacity: logo, blur: (1 - logo) * 3, screen: true });
  }
  const l1 = prog(t, END.line, END.line + 0.6, ease.outCubic);
  if (l1 > 0) r.text(display(56, '#d5d7dc', 700), 'Put the crowd where you want it.', { x: 960, y: 345 + (1 - l1) * 22, anchor: 'baseline-center', opacity: l1, blur: (1 - l1) * 2.5, screen: true });
}

// ── One frame ───────────────────────────────────────────────────────────────────────────────────
export function draw(r: Renderer, t: number): void {
  const b = beatsAt(t);
  r.background(C.space);
  const impact = hit(t, DROP, 0.32);
  const [shx, shy] = shake(t, 16 * impact, 3);
  r.post({ bloom: 0.14, bloomThreshold: 0.85, grain: 0.02, vignette: 0.32, aberration: 0.0003 + 0.005 * impact, offsetX: shx, offsetY: shy });

  const cam = camAt(t);
  // the drop's punch: a small push-in that settles (no jump: the impact's attack is 2 frames)
  const punch = 1 + 0.05 * impact;
  const c2 = { ...cam, zoom: cam.zoom * punch };
  r.camera(engineCamera(c2));

  // how the map looks right now
  const consoleDim = prog(t, CONSOLE.in - 0.25, CONSOLE.in + 0.75) * (1 - prog(t, CONSOLE.out, CONSOLE.gone + 0.5));
  const breathDim = bump(t, BREATH[0] + 1, DROP) * 0.35;
  const phoneDim = Math.max(prog(t, PHONE1.in, PHONE1.in + 0.6) * (1 - prog(t, PHONE1.out, PHONE1.out + 0.5)), prog(t, PHONE2.in, PHONE2.in + 0.6) * (1 - prog(t, PHONE2.out, PHONE2.out + 0.5)));
  const endDim = prog(t, END.zoom[0], END.logo) * 0.25;
  const dim = 1 - 0.72 * consoleDim - breathDim - 0.22 * phoneDim - endDim;
  const pulse = END.pulses.reduce((m, p) => Math.max(m, bump(t, p, p + 1.6)), 0);
  const lit = {
    disc: Math.min(1, prog(t, DROP, DROP + 0.4, ease.outCubic) + 0.0) * (b < END.zoom[0] ? 1 : 0.7 + 0.3 * pulse),
    partner: prog(t, DROP + 0.5, DROP + 0.9, ease.outCubic) * (b < END.zoom[0] ? 1 : 0.7 + 0.3 * pulse),
  };
  const beams = { disc: prog(t, DROP, DROP + 1.2, ease.outCubic), partner: prog(t, DROP + 0.5, DROP + 1.7, ease.outCubic) };
  const labels = 1 - 0.4 * prog(t, END.zoom[0], END.logo);
  drawMap(r, t, c2, { dim: Math.max(0.2, dim), lit, beams, beamGain: 1 - 0.75 * prog(t, END.zoom[0], END.logo), labels });

  // no full-frame flash at the drop: an additive white over the whole frame greys it (frames 781–782 of the first cut);
  // the drop's light is the prizes' own (beam + glow), the punch and the aberration

  drawConsole(r, t);
  drawPhone(r, t, PHONE1, 1530);
  drawPhone(r, t, PHONE2, 1530);
  drawWords(r, t);
  if (b >= END.logo - 0.1) drawEnd(r, t);
  label(r, 1 - prog(t, END.logo - 1, END.logo));
  void EMPTY; void PARTNER;
}

/** Motion-blur subframes per frame: more on the fast moves (the pans, the drop). */
export function samplesFor(frame: number, fps: number, full: number): number {
  const b = beatsAt(frame / fps);
  if (full <= 1) return 1;
  if ((b >= 5 && b < 12) || (b >= 23.5 && b < 30) || (b >= 33.5 && b < 35.5) || (b >= 41.5 && b < 44.5)) return full + 4;
  return full;
}
