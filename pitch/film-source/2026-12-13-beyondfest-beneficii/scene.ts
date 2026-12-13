/**
 * THE FILM «Beneficii»: the organizer plays his festival. One draw(r, t): the 3D map of the REAL zones is the board; the
 * game layer (HUD 0/6 → 6/6, «BENEFICIU DEBLOCAT» toasts, stamps, stickers) and the slammed titles come over it.
 * Every hard cut is hidden under a lime / violet / gold colour wipe (never a full-frame white flash).
 */
import { clamp, ease, mix, shake, type Renderer } from '../../engine';
import { BENEFITS, BEN_LEN, FINALE, INTRO, PLAY, TOAST_DELAY, WIPES, benAt, beatsAt } from './beat';
import { C, bump, display, glowTex, hit, mono, prog, ringTex, rnd } from './lib';
import { CHILL, DISC, PART, camAt, drawMap, engineCamera, project } from './map';

const M = (name: string) => `/media/markers/${name}.png`;

// ── Slammed titles (bottom-left): scale with overshoot, slightly rotated, then straight ──────────
function slam(r: Renderer, t: number, at: number, out: number, lines: string[], size = 112, x = 100, y = 870, center = false): void {
  const b = beatsAt(t);
  if (b < at || b > out + 0.3) return;
  lines.forEach((line, i) => {
    const a = at + i * 0.18;
    const u = clamp((b - a) / 0.42);
    if (u <= 0) return;
    const s = mix(2.3, 1, ease.outBack(u));
    const rot = -0.11 * (1 - ease.outCubic(clamp((b - a) / 0.8)));
    const o = Math.min(1, u * 5) * (1 - clamp((b - out) / 0.25));
    r.text(display(size, i === 1 && lines.length === 2 && center ? C.text : C.text, 900), line, {
      x, y: y + i * size * 1.02, anchor: center ? 'baseline-center' : 'baseline-left', scale: s, rotZ: rot, opacity: o, blur: (1 - Math.min(1, u * 2)) * 3, screen: true,
      shadow: { blur: 34, opacity: 0.6 * o },
    });
  });
}

// ── Stamps («AGLOMERAT», «GOL») ──────────────────────────────────────────────────────────────────
function stamp(r: Renderer, t: number, at: number, out: number, text: string, x: number, y: number, color: string, size = 64): void {
  const b = beatsAt(t);
  if (b < at || b > out + 0.3) return;
  const u = clamp((b - at) / 0.3);
  const s = mix(2.6, 1, ease.outBack(u));
  const o = Math.min(1, u * 4) * (1 - clamp((b - out) / 0.25));
  const w = text.length * size * 0.72 + 50, h = size * 1.35;
  r.quad({ tex: ringTex(r, w, h, 16, 7), x, y, w: w + 28, h: h + 28, rotZ: -0.13, scale: s, tint: color, tintMix: 1, opacity: o, screen: true });
  r.text(display(size, color, 900), text, { x, y: y + size * 0.36, anchor: 'baseline-center', rotZ: -0.13, scale: s, opacity: o, screen: true });
}

// ── The game HUD: «ORGANIZATOR · n/6» and six pips ──────────────────────────────────────────────
const unlockAt = (i: number) => benAt(i) + TOAST_DELAY;
function hud(r: Renderer, t: number): void {
  const b = beatsAt(t);
  const on = prog(t, PLAY.hud, PLAY.hud + 0.5, ease.outBack) * (1 - prog(t, FINALE.logo - 0.6, FINALE.logo));
  if (on <= 0.01) return;
  let n = 0;
  BENEFITS.forEach((_, i) => { if (b >= unlockAt(i)) n++; });
  const last = n > 0 ? unlockAt(n - 1) : -10;
  const pop = 1 + 0.35 * hit(t, last, 0.28);
  const x0 = 64, y0 = 58;
  r.quad({ color: '#121419', x: x0 + 190, y: y0 + 52, w: 380, h: 112, radius: 22, opacity: 0.92 * on, screen: true, shadow: { blur: 30, opacity: 0.5 * on, y: 10 } });
  r.text(mono(17, C.muted), 'Organizator', { x: x0 + 26, y: y0 + 38, opacity: on, screen: true });
  r.text(display(56, C.gold, 900), `${n}/6`, { x: x0 + 26, y: y0 + 92, scale: pop, opacity: on, screen: true });
  for (let i = 0; i < 6; i++) {
    const got = b >= unlockAt(i);
    const p = got ? 1 + 0.5 * hit(t, unlockAt(i), 0.25) : 1;
    r.quad({ color: got ? C.gold : '#2a2e37', x: x0 + 190 + i * 30, y: y0 + 74, w: 20 * p, h: 20 * p, radius: 10 * p, opacity: on, screen: true });
  }
}

// ── «BENEFICIU DEBLOCAT» toast (top-right): gold badge with the real 3D model's icon ────────────
function toast(r: Renderer, t: number): void {
  const b = beatsAt(t);
  BENEFITS.forEach((ben, i) => {
    const a = unlockAt(i), z = benAt(i) + BEN_LEN - 0.45;
    if (b < a || b > z + 0.3) return;
    const inn = ease.outBack(clamp((b - a) / 0.5));
    const out = ease.inCubic(clamp((b - z) / 0.3));
    const w = 800, h = 132;
    const cx = 1860 - w / 2 + (1 - inn) * 900, cy = 70 + h / 2 - out * 220;
    const o = Math.min(1, (b - a) * 6) * (1 - out);
    r.quad({ color: C.gold, x: cx, y: cy, w: w + 4, h: h + 4, radius: 26, opacity: o, screen: true, shadow: { blur: 40, opacity: 0.55 * o, y: 14 } });
    r.quad({ color: '#15171d', x: cx, y: cy, w, h, radius: 24, opacity: o, screen: true });
    const bx = cx - w / 2 + 74;
    const spark = hit(t, a + 0.15, 0.3);
    r.quad({ tex: glowTex(r), x: bx, y: cy, w: 220, h: 220, blend: 'add', tint: C.gold, tintMix: 1, opacity: (0.35 + 0.6 * spark) * o, screen: true });
    r.quad({ color: C.gold, x: bx, y: cy, w: 104, h: 104, radius: 52, scale: 1 + 0.18 * spark, opacity: o, screen: true });
    r.quad({ color: '#1b1d23', x: bx, y: cy, w: 90, h: 90, radius: 45, opacity: o, screen: true });
    r.image(M(ben.icon), { x: bx, y: cy, w: 84, h: 84, opacity: o, scale: 1 + 0.18 * spark, screen: true });
    r.text(mono(16, C.gold), `Beneficiu deblocat · ${i + 1}/6`, { x: cx - w / 2 + 140, y: cy - 14, opacity: o, screen: true });
    r.text(display(29, C.text, 700), ben.name, { x: cx - w / 2 + 140, y: cy + 30, opacity: o, screen: true });
  });
}

// ── Colour wipes: three slanted blocks sweep left → right; the cut happens while they cover the frame ─
const WIPE_COLORS = [C.lime, C.violet, C.gold];
function wipes(r: Renderer, t: number): void {
  const b = beatsAt(t);
  WIPES.forEach((w, n) => {
    if (b < w - 0.7 || b > w + 0.7) return;
    for (let k = 0; k < 3; k++) {
      const u = (b - (w - 0.45) + (2 - k) * 0.09) / 0.9;
      if (u < 0 || u > 1) continue;
      const x = mix(-1400, 3320, u);
      r.quad({ color: WIPE_COLORS[(n + k) % 3]!, x, y: 540, w: 2400, h: 1700, rotZ: 0.18, screen: true });
    }
  });
}

// ── The console insert (real capture, b9–11.4) ──────────────────────────────────────────────────
function consoleInsert(r: Renderer, t: number): void {
  const b = beatsAt(t);
  if (b < PLAY.console || b > PLAY.out + 0.5) return;
  const inn = ease.outBack(clamp((b - PLAY.console) / 0.5));
  const out = ease.inCubic(clamp((b - PLAY.out) / 0.45));
  const s = mix(0.55, 1, inn) * (1 - 0.25 * out);
  const o = Math.min(1, (b - PLAY.console) * 5) * (1 - out);
  const cx = 1255, cy = 585, w = 980, h = 551;
  const crop: [number, number, number, number] = [560 / 1920, 0, 1, 765 / 1080];
  r.quad({ color: '#2a2e37', x: cx, y: cy, w: (w + 6) * s, h: (h + 6) * s, radius: 20 * s, rotZ: 0.02 * (1 - inn), opacity: o, screen: true, shadow: { blur: 60, opacity: 0.7 * o, y: 24 } });
  r.image('/media/console/place-2-draft.png', { x: cx, y: cy, w: w * s, h: h * s, uv: crop, radius: 18 * s, opacity: o, screen: true });
  const pub = prog(t, PLAY.published, PLAY.published + 0.3);
  if (pub > 0) r.image('/media/console/place-3-published.png', { x: cx, y: cy, w: w * s, h: h * s, uv: crop, radius: 18 * s, opacity: o * pub, screen: true });
  // the «Publică» button (CSS 1781.9, 56.5, 82.6×36 in the 1360×765 crop starting at x 560)
  const ring = prog(t, PLAY.ring, PLAY.ring + 0.3) * (1 - out);
  if (ring > 0.01) {
    const sx = (w * s) / 1360;
    const bx = cx - (w * s) / 2 + (1781.9 + 41.3 - 560) * sx, by = cy - (h * s) / 2 + (56.5 + 18) * sx;
    const rw = 82.6 * sx + 16, rh = 36 * sx + 14;
    r.quad({ tex: ringTex(r, rw, rh, 10), x: bx, y: by, w: rw + 28, h: rh + 28, scale: 1 + 0.3 * (1 - ring) - 0.08 * hit(t, PLAY.published, 0.25), tint: C.lime, tintMix: 1, opacity: ring, screen: true });
  }
  r.text(mono(16, '#a9abb2'), 'Consola organizatorului · ecran real', { x: cx + (w * s) / 2, y: cy - (h * s) / 2 - 18, anchor: 'baseline-right', opacity: o, screen: true });
}

// ── Stickers: the REAL characters' icons jump in, with a mission chip ──────────────────────────
function sticker(r: Renderer, t: number, at: number, out: number, icon: string, x: number, y: number, tilt: number, chip: string): void {
  const b = beatsAt(t);
  if (b < at || b > out + 0.4) return;
  const u = clamp((b - at) / 0.45);
  const s = Math.max(0.01, ease.outBack(u)) * (1 - ease.inCubic(clamp((b - out) / 0.35)));
  const jump = -60 * Math.sin(Math.PI * clamp((b - at) / 0.45));
  const rot = tilt * (1 - 0.6 * ease.outCubic(u));
  r.group({ x, y: y + jump, rotZ: rot, scale: s }, () => {
    r.quad({ color: '#ffffff', x: 0, y: 0, w: 178, h: 178, radius: 44, screen: true, shadow: { blur: 30, opacity: 0.55, y: 14 } });
    r.image(M(icon), { x: 0, y: -4, w: 160, h: 160, screen: true });
    r.quad({ color: C.lime, x: 0, y: 112, w: chip.length * 12 + 34, h: 36, radius: 18, screen: true });
    r.text(mono(16, '#101114', 700), chip, { x: 0, y: 118, anchor: 'baseline-center', screen: true });
  });
}

// ── B5: the long queue at one activation splits over three ──────────────────────────────────────
function queueScene(r: Renderer, t: number): void {
  const b = beatsAt(t);
  const a = benAt(4);
  if (b < a || b >= a + BEN_LEN) return;
  const xs = [640, 960, 1280];
  const pop = (k: number) => ease.outBack(clamp((b - (k === 0 ? a + 0.1 : a + 1.6 + k * 0.2)) / 0.4));
  xs.forEach((x, k) => {
    const s = pop(k);
    if (s <= 0.01) return;
    r.quad({ tex: glowTex(r), x, y: 470, w: 380, h: 300, blend: 'add', tint: k === 0 ? C.gold : C.violet, tintMix: 1, opacity: 0.35 * Math.min(1, s), screen: true });
    r.image(M('sponsor_stand'), { x, y: 450, w: 230, h: 230, scale: Math.max(0.01, s), screen: true });
  });
  for (let j = 0; j < 24; j++) {
    const q: [number, number] = j < 10 ? [640, 590 + j * 34] : [640 + (j - 9) * 34, 930]; // the tail runs right, clear of the title
    const k = j % 3, s = Math.floor(j / 3);
    const d: [number, number] = [xs[k]! + (s % 2 ? 4 : -4), 590 + s * 42];
    const u = ease.inOutCubic(clamp((b - (a + 2.1 + j * 0.035)) / 1.2));
    const moving = u > 0 && u < 1;
    const bob = moving ? Math.abs(Math.sin(t * 18 + j)) * 8 : Math.abs(Math.sin(t * 3 + j)) * 2;
    r.quad({ color: C.person, x: mix(q[0], d[0], u), y: mix(q[1], d[1], u) - bob, w: 20, h: 44, ay: 1, radius: 10, screen: true, shadow: { blur: 10, opacity: 0.4, y: 4 } });
  }
  stamp(r, t, a + 0.6, a + 2.0, 'AGLOMERAT', 1010, 770, C.stamp, 58);
}

// ── B6: vouchers, drinks and tokens fly to the bar ──────────────────────────────────────────────
function barScene(r: Renderer, t: number): void {
  const b = beatsAt(t);
  const a = benAt(5);
  if (b < a || b >= a + BEN_LEN) return;
  const bx = 1340, by = 520;
  const icons = ['voucher', 'drink', 'token', 'coin_bundle', 'drink', 'voucher'];
  let arrivals = 0;
  for (let k = 0; k < 18; k++) {
    const t0 = a + 0.35 + k * 0.24, dur = 1.15;
    const u = (b - t0) / dur;
    if (u >= 1) arrivals += Math.exp(-(b - t0 - dur) * 6);
    if (u < 0 || u > 1.15) continue;
    const sx = 180 + rnd(k, 51) * 520, sy = 360 + rnd(k, 52) * 560;
    const e = clamp(u);
    const x = mix(sx, bx, e), y = mix(sy, by, e) - Math.sin(Math.PI * e) * (180 + rnd(k, 53) * 160);
    const s = u > 1 ? Math.max(0.01, 1 - (u - 1) * 6) : 1;
    r.image(M(icons[k % icons.length]!), { x, y, w: 120, h: 120, rotZ: (rnd(k, 54) - 0.5) * 2 + e * 4, scale: s * (1 - 0.45 * e), opacity: Math.min(1, u * 6), screen: true });
  }
  const s = ease.outBack(clamp((b - a - 0.1) / 0.45));
  r.quad({ tex: glowTex(r), x: bx, y: by, w: 520, h: 520, blend: 'add', tint: C.gold, tintMix: 1, opacity: Math.min(0.9, 0.35 + 0.5 * arrivals), screen: true });
  r.group({ x: bx, y: by, scale: Math.max(0.01, s) * (1 + 0.06 * Math.min(1, arrivals)), rotZ: 0.06 }, () => {
    r.quad({ color: '#ffffff', x: 0, y: 0, w: 230, h: 230, radius: 54, screen: true, shadow: { blur: 34, opacity: 0.55, y: 16 } });
    r.image(M('npc_barista'), { x: 0, y: -6, w: 210, h: 210, screen: true });
    r.quad({ color: C.gold, x: 0, y: 142, w: 96, h: 40, radius: 20, screen: true });
    r.text(mono(18, '#101114', 700), 'Bar', { x: 0, y: 149, anchor: 'baseline-center', screen: true });
  });
}

// ── B4: the real QR prize screen, in a phone ────────────────────────────────────────────────────
function phone(r: Renderer, t: number): void {
  const b = beatsAt(t);
  const a = benAt(3) + 0.75, z = benAt(3) + BEN_LEN - 0.6;
  if (b < a || b > z + 0.5) return;
  const inn = ease.outBack(clamp((b - a) / 0.55));
  const out = ease.inCubic(clamp((b - z) / 0.4));
  const o = Math.min(1, (b - a) * 5) * (1 - out);
  r.group({ x: 1560, y: 600 + (1 - inn) * 500 + out * 900, scale: 0.8, rotZ: 0.06 * (1 - inn) + 0.03 }, () => {
    r.quad({ color: '#2b2e36', x: 0, y: 0, w: 420, h: 874, radius: 62, opacity: o, screen: true, shadow: { blur: 70, opacity: 0.75 * o, y: 30 } });
    r.quad({ color: '#0d0e12', x: 0, y: 0, w: 412, h: 866, radius: 58, opacity: o, screen: true });
    r.image('/media/phone/p11-qr.png', { x: 0, y: 0, w: 390, h: 844, radius: 48, opacity: o, screen: true });
  });
}

// ── The finale ───────────────────────────────────────────────────────────────────────────────────
const RAIN = ['voucher', 'tshirt', 'drink', 'wristband', 'token', 'coin_bundle', 'cap', 'voucher', 'drink'];
function finale(r: Renderer, t: number): void {
  const b = beatsAt(t);
  if (b < FINALE.at) return;
  slam(r, t, FINALE.at + 0.2, FINALE.out, ['6/6'], 150, 960, 250, true);
  slam(r, t, FINALE.at + 0.7, FINALE.out, ['Toată lumea câștigă.'], 104, 960, 390, true);
  const chips: Array<[string, string]> = [['Organizator', C.lime], ['Parteneri', C.violet], ['Festivalieri', C.gold]];
  chips.forEach(([text, col], i) => {
    const a = FINALE.chips + i * 0.5;
    const u = clamp((b - a) / 0.4);
    if (u <= 0 || b > FINALE.out + 0.3) return;
    const s = Math.max(0.01, ease.outBack(u)) * (1 - clamp((b - FINALE.out) / 0.25));
    const w = text.length * 21 + 60, x = 960 + (i - 1) * 330;
    r.quad({ color: col, x, y: 500, w: w + 6, h: 70, radius: 35, scale: s, screen: true });
    r.quad({ color: '#15171d', x, y: 500, w: w, h: 64, radius: 32, scale: s, screen: true });
    r.text(display(34, C.text, 700), text, { x, y: 512, anchor: 'baseline-center', scale: s, screen: true });
  });
  // the end card's scrim: a soft dark ellipse under the three lines (the map stays visible only at the edges), so the
  // Main Stage truss, the crowd and the lime trails never show through «BeyondFest.» or under the lime «Play it.»
  const scrim = prog(t, FINALE.logo - 0.4, FINALE.logo + 0.3);
  if (scrim > 0.01) {
    const tex = r.textures.canvas('scrim', 512, 256, (c) => {
      c.setTransform(1, 0, 0, 0.5, 0, 0);
      const g = c.createRadialGradient(256, 256, 0, 256, 256, 256);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.68, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 512);
    });
    r.quad({ tex, x: 960, y: 570, w: 2000, h: 900, tint: '#07080b', tintMix: 1, opacity: 0.95 * scrim, screen: true });
  }
  // the prize rain (REAL item icons), clear of the logo and the line
  for (let k = 0; k < 44; k++) {
    const t0 = FINALE.rain + rnd(k, 61) * 6;
    const a = (b - t0) * 0.46875;
    if (a < 0) continue;
    const y = -160 + a * (520 + rnd(k, 62) * 360) + a * a * 260;
    if (y > 1250) continue;
    const x = 60 + rnd(k, 63) * 1800 + Math.sin(a * 3 + k) * 30;
    let o = 1;
    if (b > FINALE.logo - 0.5) { const d = Math.hypot(Math.max(0, Math.abs(x - 960) - 680), Math.max(0, Math.abs(y - 560) - 290)); o = clamp(d / 120); }
    if (o <= 0.01) continue;
    const s = 120 + rnd(k, 64) * 110;
    r.image(M(RAIN[k % RAIN.length]!), { x, y, w: s, h: s, rotZ: (rnd(k, 65) - 0.5) * 1.2 + a * (rnd(k, 66) - 0.5) * 5, opacity: o, screen: true });
  }
  const logo = prog(t, FINALE.logo, FINALE.logo + 0.5, ease.outBack);
  if (logo > 0) {
    const ls = mix(1.8, 1, logo), lo = Math.min(1, logo * 3);
    const tex = r.text(display(150, C.text, 800), 'BeyondFest', { x: 945, y: 470, anchor: 'baseline-center', scale: ls, opacity: lo, screen: true });
    r.text(display(150, C.lime, 800), '.', { x: 945 + ((tex.lw - tex.pad * 2) / 2 + 4) * ls, y: 470, scale: ls, opacity: lo, screen: true });
  }
  const l1 = prog(t, FINALE.line1, FINALE.line1 + 0.5, ease.outCubic);
  if (l1 > 0) r.text(display(58, '#d5d7dc', 700), 'Don’t just attend the festival.', { x: 960, y: 580 + (1 - l1) * 24, anchor: 'baseline-center', opacity: l1, screen: true });
  const l2 = clamp((b - FINALE.line2) / 0.4);
  if (l2 > 0) r.text(display(126, C.lime, 900), 'Play it.', { x: 960, y: 730, anchor: 'baseline-center', scale: mix(2.2, 1, ease.outBack(l2)), rotZ: -0.08 * (1 - ease.outCubic(l2)), opacity: Math.min(1, l2 * 4), screen: true });
}

function label(r: Renderer, o: number): void {
  if (o <= 0.01) return;
  r.text({ family: 'MonoRO', weight: 600, size: 17, color: '#a9abb2', tracking: 0.04 }, 'Ilustrație · ecrane, zone și modele 3D reale din aplicație', { x: 1880, y: 1046, anchor: 'baseline-right', opacity: o, screen: true });
}

// ── One frame ───────────────────────────────────────────────────────────────────────────────────
const SLAMS = [INTRO.title, INTRO.stamp, PLAY.title, ...BENEFITS.map((_, i) => benAt(i) + 0.05), benAt(0) + 0.5, FINALE.at + 0.2, FINALE.line2];
export function draw(r: Renderer, t: number): void {
  const b = beatsAt(t);
  r.background(C.space);
  const impact = SLAMS.reduce((m, s) => Math.max(m, hit(t, s, 0.22)), 0);
  const [shx, shy] = shake(t, 14 * impact, 5);
  r.post({ bloom: 0.14, bloomThreshold: 0.85, grain: 0.02, vignette: 0.3, aberration: 0.0003 + 0.004 * impact, offsetX: shx, offsetY: shy });

  const cam = camAt(t);
  r.camera(engineCamera(cam));
  const inB = (i: number) => b >= benAt(i) && b < benAt(i) + BEN_LEN;
  const screenScene = inB(4) || inB(5);
  const dim = screenScene ? 0.3 : b >= PLAY.console && b < PLAY.out + 0.5 ? 0.55 : b >= FINALE.at ? 0.8 - 0.2 * prog(t, FINALE.logo - 0.4, FINALE.logo + 0.3) : 1;
  const pulse = b >= FINALE.at ? 0.75 + 0.25 * Math.cos(((b % 2) / 2) * Math.PI * 2) : 1;
  const lit = {
    disc: prog(t, benAt(0) + 0.5, benAt(0) + 0.8) * pulse,
    chill: prog(t, benAt(1) + 0.5, benAt(1) + 0.8) * pulse,
    prize: prog(t, benAt(1) + 0.7, benAt(1) + 1.0) * pulse,
    partner: prog(t, benAt(3) + 0.3, benAt(3) + 0.6) * pulse,
  };
  drawMap(r, t, cam, {
    dim,
    lit,
    beams: { disc: prog(t, benAt(0) + 0.5, benAt(0) + 1.5, ease.outCubic), partner: prog(t, benAt(3) + 0.3, benAt(3) + 1.3, ease.outCubic) },
    drop: prog(t, benAt(0), benAt(0) + 0.5, ease.inCubic),
    labels: screenScene ? 0 : 1,
  });

  // B5 and B6 are drawn scenes: the board goes dark under them (in and out on the wipes)
  if (screenScene) r.quad({ color: C.space, x: 960, y: 540, w: 1920, h: 1080, opacity: 0.84, screen: true });
  // intro stamps on the map
  const pm = project(cam, -60, -36), pd = project(cam, DISC[0], DISC[1]), pp = project(cam, PART[0], PART[1]);
  stamp(r, t, INTRO.stamp, INTRO.whip1 - 0.1, 'AGLOMERAT', pm.x, pm.y - 40, C.stamp);
  stamp(r, t, INTRO.gol1, INTRO.whip2 - 0.1, 'GOL', pd.x, pd.y, '#b4bac4');
  stamp(r, t, INTRO.gol2, PLAY.at - 0.2, 'GOL', pp.x, pp.y, '#b4bac4');

  // B3: the characters jump in where their missions are
  const s3 = benAt(2), e3 = benAt(2) + BEN_LEN - 0.5;
  const pdj = project(cam, DISC[0], DISC[1] - 6), pmi = project(cam, CHILL[0], CHILL[1] - 6), ple = project(cam, PART[0] + 6, PART[1] - 8);
  sticker(r, t, s3 + 0.5, e3, 'npc_dj', pdj.x, pdj.y - 90, 0.12, 'Misiune');
  sticker(r, t, s3 + 1.0, e3, 'npc_explorer', pmi.x, pmi.y - 90, -0.1, 'Misiune');
  sticker(r, t, s3 + 1.5, e3, 'npc_barista', ple.x, ple.y - 90, 0.08, 'Misiune');

  queueScene(r, t);
  barScene(r, t);
  phone(r, t);
  consoleInsert(r, t);

  // titles
  slam(r, t, INTRO.title, PLAY.at - 0.3, ['Festivalul tău.'], 128);
  slam(r, t, PLAY.title, benAt(0) - 0.3, ['Hai să-l jucăm.'], 128);
  BENEFITS.forEach((ben, i) => slam(r, t, benAt(i) + 0.05, benAt(i) + BEN_LEN - 0.3, ben.title, 112));
  finale(r, t);

  hud(r, t);
  toast(r, t);
  label(r, 1 - prog(t, FINALE.logo - 0.6, FINALE.logo));
  wipes(r, t);
  void bump;
}

/** Motion-blur subframes: more on the whips, the wipes and the whip-zoom. */
export function samplesFor(frame: number, fps: number, full: number): number {
  const b = beatsAt(frame / fps);
  if (full <= 1) return 1;
  const fast = (b >= INTRO.whip1 && b < INTRO.whip1 + 0.6) || (b >= INTRO.whip2 && b < INTRO.whip2 + 0.6) || WIPES.some((w) => Math.abs(b - w) < 0.6) || (b >= benAt(1) && b < benAt(1) + 1);
  return fast ? full + 3 : full;
}
