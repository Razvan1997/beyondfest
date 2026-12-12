/**
 * THE FILM, beat by beat (README.md has the story). One draw(r, t) for the whole film: the world is always there; the
 * phone (real /play screens) and the big words come over it on their beats.
 */
import { clamp, ease, shake, type Renderer, type TextStyle } from '../../engine';
import { BEAT, CROWD, DIVE, DROP, END, HOOK, PHONE2_IN, PHONE2_OUT, PHONE_IN, RAIN, SCREENS, SCREENS2, TRY, WORDS, beatsAt, sec } from './beat';
import { drawChest, type ChestPose } from './chest';
import { C, bubbleTex, bump, display, glowTex, hit, prog, rnd, since } from './lib';
import { drawBackdrop, drawWalker, walkers } from './world';

const CHEST = { x: 760, y: 760, size: 760 };

// ── The chest's acting, as a pose per instant ───────────────────────────────────────────────────
function pose(t: number): ChestPose {
  const b = beatsAt(t);
  const p: ChestPose = { ...CHEST, lid: 0, eyes: 1, lookX: 0, lookY: 0, mouth: 'none' };
  if (b < 4) {
    // the hook: the lid lifts like eyelids, a blink, a look at the crowd, a sigh
    p.lid = 15 * prog(t, HOOK.eyesOpen, HOOK.eyesOpen + 0.5, ease.outCubic);
    p.eyes = 1 - bump(t, HOOK.blink, HOOK.blink + 0.35);
    p.lookX = prog(t, HOOK.look, HOOK.look + 0.4);
    const sigh = prog(t, HOOK.sigh, HOOK.sigh + 0.6);
    p.lid -= 5 * sigh;
    p.eyes *= 1 - 0.35 * sigh;
    p.lookY = 0.6 * sigh;
    p.squash = 0.05 * bump(t, HOOK.sigh, HOOK.sigh + 1);
    p.lid += 5 * prog(t, 3.6, 4, ease.outCubic);
    return p;
  }
  if (b < 8) {
    // try 1: it hops, higher and higher
    p.lid = 15; p.lookX = 1; p.mouth = 'smile';
    const heights = [60, 115, 180];
    TRY.hop.hops.forEach((h0, i) => {
      const u = clamp((t - sec(h0)) / (0.62 * BEAT * 1.2));
      if (u > 0 && u < 1) p.y = CHEST.y - heights[i]! * Math.sin(Math.PI * u);
      p.squash = (p.squash ?? 0) + 0.12 * bump(t, h0 - 0.18, h0) - 0.1 * bump(t, h0, h0 + 0.3) + 0.14 * bump(t, h0 + 0.7, h0 + 0.95);
    });
    const look = prog(t, TRY.hop.look, TRY.hop.look + 0.4);
    p.lookY = 0.5 * look; p.eyes = 1 - 0.3 * look;
    if (b > TRY.hop.look) p.mouth = 'flat';
    return p;
  }
  if (b < 12) {
    // try 2: it flaps its lid and shouts
    const on = b > TRY.wave.from && b < TRY.wave.to;
    p.lid = on ? 21 + 15 * Math.sin((t - sec(TRY.wave.from)) * Math.PI * 2 * 4) : 15;
    p.rot = on ? 0.06 * Math.sin((t - sec(TRY.wave.from)) * Math.PI * 2 * 2) : 0;
    p.mouth = on ? 'o' : 'flat';
    p.mouthOpen = 0.6 + 0.4 * Math.abs(Math.sin(t * 12));
    p.lookX = on ? 0.8 : 1;
    const look = prog(t, TRY.wave.look, TRY.wave.look + 0.4);
    p.lookY = 0.5 * look; p.eyes = 1 - 0.3 * look;
    return p;
  }
  if (b < 16) {
    // try 3: it turns on its own light; nobody comes; the light dies; it slumps
    const open = prog(t, TRY.light.open, TRY.light.open + 0.3, ease.outBack);
    const close = prog(t, TRY.light.off, TRY.light.off + 0.35, ease.inOutCubic);
    p.lid = 15 + (80 - 15) * open - (80 - 9) * close;
    const flick = b > TRY.light.flicker && b < TRY.light.off ? (Math.sin(t * 90) > 0.2 ? 1 : 0.25) : 1;
    p.beam = prog(t, TRY.light.beam, TRY.light.beam + 0.5) * (1 - prog(t, TRY.light.off, TRY.light.off + 0.1)) * flick;
    p.lookX = b < 14 ? 1 : 0.4;
    p.lookY = b < 14 ? -0.4 : 0.7;
    p.eyes = b < TRY.light.off ? 1 : 0.6;
    p.mouth = b < 14 ? 'smile' : 'frown';
    p.squash = 0.08 * prog(t, TRY.light.slump, TRY.light.slump + 0.5);
    return p;
  }
  if (b < CROWD.from) {
    // while the phone is up: still alone, sad
    return { ...p, lid: 9, eyes: 0.6, lookY: 0.7, squash: 0.08, mouth: 'frown' };
  }
  if (b < DROP) {
    // the crowd walks in; it cannot believe it; the breath
    const wake = prog(t, CROWD.from + 0.5, CROWD.from + 1.2, ease.outBack);
    p.lid = 9 + 9 * wake;
    p.eyes = 0.6 + 0.4 * wake;
    p.lookX = 1 - 1.3 * prog(t, 25, 26.5);
    p.lookY = 0.7 - 0.9 * wake;
    p.squash = 0.08 * (1 - wake) + 0.14 * bump(t, 27.4, DROP); // anticipation
    p.mouth = b < 26 ? 'flat' : 'o';
    p.mouthOpen = 0.5;
    return p;
  }
  if (b < END.in) {
    // the DROP: it bursts open, joy
    const burst = prog(t, DROP, DROP + 0.45, ease.outBack);
    p.lid = 18 + (110 - 18) * burst;
    p.squash = -0.16 * bump(t, DROP, DROP + 0.8);
    p.eyeKind = 'happy';
    p.mouth = 'grin';
    p.y = CHEST.y - 40 * bump(t, DROP, DROP + 0.7);
    return p;
  }
  // the punchline: empty, happy, exhausted; the wink
  const breath = Math.sin(t * Math.PI * 1.0);
  const wink = beatsAt(t) > END.wink && beatsAt(t) < END.wink + 0.9;
  return { x: 560, y: 820, size: 700, lid: 110, squash: 0.07 + 0.025 * breath, eyes: wink ? 1 : 0.55, lookY: wink ? 0 : 0.5, eyeKind: wink ? 'wink' : 'open', mouth: 'grin', sweat: prog(t, END.in + 0.5, END.in + 1.2) };
}

// ── The phone of a festival-goer: real /play screens in a drawn phone ────────────────────────────
const PHONE = { x: 1390, y: 560, w: 405, h: 876 };
function screenAt(list: ReadonlyArray<{ at: number; name: string }>, b: number): { cur: string; prev: string | null; mixIn: number } {
  let i = 0;
  for (let k = 0; k < list.length; k++) if (b >= list[k]!.at) i = k;
  const mixIn = clamp((b - list[i]!.at) / 0.3);
  return { cur: list[i]!.name, prev: i > 0 ? list[i - 1]!.name : null, mixIn };
}
function drawPhone(r: Renderer, x: number, y: number, scale: number, rot: number, blur: number, screens: { cur: string; prev: string | null; mixIn: number }, opacity = 1): void {
  r.group({ x, y, rotZ: rot, scale }, () => {
    r.quad({ tex: glowTex(r), x: 0, y: 40, w: PHONE.w * 2.2, h: PHONE.h * 1.4, opacity: 0.6 * opacity, tint: '#000000', tintMix: 1 });
    r.quad({ color: '#2b2e36', x: 0, y: 0, w: PHONE.w + 34, h: PHONE.h + 34, radius: 66, opacity, blur });
    r.quad({ color: '#0d0e12', x: 0, y: 0, w: PHONE.w + 26, h: PHONE.h + 26, radius: 62, opacity, blur });
    if (screens.prev && screens.mixIn < 1) r.image(`/media/phone/${screens.prev}.png`, { x: 0, y: 0, w: PHONE.w, h: PHONE.h, radius: 50, opacity, blur });
    r.image(`/media/phone/${screens.cur}.png`, { x: 0, y: 0, w: PHONE.w, h: PHONE.h, radius: 50, opacity: opacity * (screens.prev ? ease.inOutCubic(screens.mixIn) : 1), blur });
    // the hand: four fingers round the right edge, the thumb on the left (a graphite silhouette)
    const hand = '#1c1e24';
    for (let f = 0; f < 4; f++) r.quad({ color: hand, x: PHONE.w / 2 + 16, y: 120 + f * 78, w: 46, h: 70, radius: 23, opacity, blur });
    r.quad({ color: hand, x: -PHONE.w / 2 - 20, y: 300, w: 58, h: 150, radius: 29, rotZ: 0.25, opacity, blur });
    r.quad({ color: hand, x: 10, y: PHONE.h / 2 + 150, w: PHONE.w + 120, h: 360, radius: 120, opacity, blur });
  });
}

// ── The big words ───────────────────────────────────────────────────────────────────────────────
function drawWords(r: Renderer, t: number): void {
  const b = beatsAt(t);
  for (const w of WORDS) {
    if (b < w.at - 0.01 || b > w.out + 0.3) continue;
    const world = w.at >= 24 && w.at < 32; // over the world: top-left, smaller, above the chest (by the word's beat, never the clock's: a word must not jump while it fades)
    const size = world ? 86 : 104;
    const x0 = 120, y0 = world ? 185 : 330;
    w.lines.forEach((line, i) => {
      const a = w.at + i * 0.25;
      const u = clamp((b - a) / 0.55);
      if (u <= 0) return;
      const e = ease.outCubic(u);
      const out = clamp((b - w.out) / 0.3);
      const st: TextStyle = display(size, C.text);
      r.text(st, line, { x: x0, y: y0 + i * size * 1.06 + (1 - e) * 36, opacity: e * (1 - out), blur: (1 - e) * 2.5, screen: true });
    });
  }
}

/** The honesty label of the composed scenes (owner's rule): small, readable, in the corner. */
function label(r: Renderer, opacity: number): void {
  if (opacity <= 0.01) return;
  r.text({ family: 'JetBrains Mono', weight: 600, size: 17, color: '#a9abb2', tracking: 0.04 }, 'Illustration · real app screens & 3D models', { x: 1880, y: 1046, anchor: 'baseline-right', opacity, screen: true });
}

// ── Tokens: the burst out of the chest, then the rain ───────────────────────────────────────────
/** Tokens never cross the big word: while «Win tokens.» is on screen they fade out before its box (top-left). */
function wordClear(x: number, y: number, t: number): number {
  const b = beatsAt(t);
  if (b < 28.6 || b > 32.1) return 1;
  const d = Math.hypot(Math.max(0, x - 820), Math.max(0, y - 340));
  return clamp(d / 90);
}
function drawTokens(r: Renderer, t: number): void {
  const t0 = sec(DROP);
  if (t < t0) return;
  const g = 2600;
  for (let i = 0; i < 44; i++) {
    const a = since(t, DROP) - rnd(i, 21) * 0.18;
    if (a < 0) continue;
    const ang = -Math.PI / 2 + (rnd(i, 22) - 0.5) * 1.9;
    const v = 1250 + rnd(i, 23) * 900;
    const x = CHEST.x + Math.cos(ang) * v * a;
    const y = CHEST.y - 300 + Math.sin(ang) * v * a + 0.5 * g * a * a;
    if (y > 1250) continue;
    const s = 56 + rnd(i, 24) * 60;
    const spin = Math.cos(a * (6 + rnd(i, 25) * 8) + i);
    const clear1 = wordClear(x, y, t);
    if (clear1 <= 0.01) continue;
    r.image('/media/chest/token.png', { x, y, w: s, h: s, scaleX: Math.max(0.12, Math.abs(spin)), rotZ: (rnd(i, 26) - 0.5) * 0.8, opacity: clear1 });
  }
  for (let i = 0; i < 70; i++) {
    const a = t - (sec(RAIN[0] + 0.5) + rnd(i, 31) * (sec(RAIN[1]) - sec(RAIN[0] + 0.5)));
    if (a < 0) continue;
    const v = 900 + rnd(i, 32) * 600;
    const y = -120 + v * a + 400 * a * a;
    if (y > 1250) continue;
    const x = 80 + rnd(i, 33) * 1760;
    const s = 44 + rnd(i, 34) * 64;
    const spin = Math.cos(a * (5 + rnd(i, 35) * 6) + i);
    const clear2 = wordClear(x, y, t);
    if (clear2 <= 0.01) continue;
    r.image('/media/chest/token.png', { x, y, w: s, h: s, scaleX: Math.max(0.12, Math.abs(spin)), rotZ: (rnd(i, 36) - 0.5) * 0.6, opacity: clear2 });
  }
}

// ── The punchline: the logo and the line ────────────────────────────────────────────────────────
function drawEnd(r: Renderer, t: number): void {
  const b = beatsAt(t);
  const x = 975;
  const logo = prog(t, END.logo, END.logo + 0.7, ease.outCubic);
  if (logo > 0) {
    const st = display(128, C.text);
    const tex = r.text(st, 'BeyondFest', { x, y: 440 + (1 - logo) * 30, opacity: logo, blur: (1 - logo) * 3 });
    r.text(display(128, C.lime), '.', { x: x + tex.lw - tex.pad * 2 + 4, y: 440 + (1 - logo) * 30, opacity: logo, blur: (1 - logo) * 3 });
  }
  const l1 = prog(t, END.line1, END.line1 + 0.6, ease.outCubic);
  if (l1 > 0) r.text(display(50, '#c9cbd1', 600), 'Don’t just attend the festival.', { x: x + 6, y: 560 + (1 - l1) * 24, opacity: l1, blur: (1 - l1) * 2.5 });
  const l2 = prog(t, END.line2, END.line2 + 0.5, ease.outBack);
  if (l2 > 0) r.text(display(100, C.text), 'Play it.', { x: x + 2, y: 690 + (1 - Math.min(1, l2)) * 30, opacity: Math.min(1, l2), blur: (1 - Math.min(1, l2)) * 2.5 });
  // the wink's little ping
  const ping = hit(t, END.wink, 0.25);
  if (ping > 0.01 && b < END.wink + 1) r.quad({ tex: glowTex(r), x: 560 + 95, y: 820 - 310, w: 160, h: 160, opacity: 0.5 * ping, blend: 'add', tint: '#fff3c4', tintMix: 1 });
}

// ── One frame ───────────────────────────────────────────────────────────────────────────────────
export function draw(r: Renderer, t: number): void {
  const b = beatsAt(t);
  r.background(C.space);
  const impact = hit(t, DROP, 0.32);
  const [shx, shy] = shake(t, 22 * impact, 3);
  r.post({ bloom: 0.1, bloomThreshold: 0.92, grain: 0.022, vignette: 0.28, aberration: 0.0003 + 0.006 * impact, offsetX: shx, offsetY: shy });

  // the camera: a slow push through the hook and the tries; a breath-in before the drop; the punchline is still
  let zoom = 1 + 0.06 * prog(t, 0, 16, ease.inOutQuad);
  if (b >= 24 && b < 40) zoom = 1.02 + 0.07 * prog(t, 26.5, 28, ease.inCubic) - 0.07 * prog(t, 28, 29, ease.outCubic);
  if (b >= END.in) zoom = 1.0;
  r.camera({ x: 960, y: 560, zoom });

  // the world: dimmed and soft while the phone is up
  const phone1 = b >= PHONE_IN && b < DIVE[1];
  const phone2 = b >= PHONE2_IN && b < PHONE2_OUT + 0.6;
  const dim = phone1 ? 1 - 0.8 * prog(t, PHONE_IN, PHONE_IN + 0.8) : phone2 ? 1 - 0.78 * prog(t, PHONE2_IN, PHONE2_IN + 0.8) * (1 - prog(t, PHONE2_OUT, PHONE2_OUT + 0.6)) : 1;

  if (b < END.in) {
    const lights = b >= DROP ? prog(t, DROP, DROP + 0.3) : 0;
    r.group({}, () => drawBackdrop(r, t, { stageLights: lights }));
    // the walkers and the chest, far to near
    const ws = walkers(t);
    const chest = pose(t);
    const items: Array<{ y: number; draw: () => void }> = ws.map((w) => ({ y: w.y, draw: () => drawWalker(r, { ...w, y: w.y - (b > DROP ? 18 * Math.abs(Math.sin((t - sec(DROP)) * 6 + w.x)) * (1 - prog(t, 30, 32)) : 0) }, dim) }));
    items.push({ y: chest.y, draw: () => drawChest(r, { ...chest, brightness: dim }) });
    items.sort((a, z) => a.y - z.y).forEach((it) => it.draw());
    if (dim < 0.999) r.quad({ color: '#000000', x: 960, y: 540, w: 2600, h: 1600, opacity: Math.min(0.88, (1 - dim) * 1.06) });
    // the speech bubble of try 2
    const bub = prog(t, TRY.wave.bubble, TRY.wave.bubble + 0.3, ease.outBack) * (1 - prog(t, 10.6, 10.9));
    if (bub > 0.01) {
      r.quad({ tex: bubbleTex(r, 470, 112), x: 1080, y: 330, w: 470 + 48, h: 112 + 78, ax: 0.08, ay: 1, scale: Math.max(0.01, bub), opacity: Math.min(1, bub) });
      r.text(display(58, '#101114'), 'OVER HERE!', { x: 1080 + 0.08 * 0 + 238 * Math.max(0.01, bub), y: 330 - 108 * Math.max(0.01, bub), anchor: 'baseline-center', scale: Math.max(0.01, bub), opacity: Math.min(1, bub) });
    }
    drawTokens(r, t);
  } else {
    // the punchline: the stage lit, the chest alone again — but empty and happy, a few tokens on the floor
    drawBackdrop(r, t, { stageLights: 1, mainStage: false });
    r.quad({ color: '#000000', x: 960, y: 540, w: 2600, h: 1600, opacity: 0.35 });
    for (let i = 0; i < 9; i++) {
      const x = 330 + rnd(i, 41) * 520, y = 850 + rnd(i, 42) * 90;
      r.image('/media/chest/token.png', { x, y, w: 64, h: 64, scaleY: 0.38, rotZ: (rnd(i, 43) - 0.5) * 0.5, brightness: 0.8 });
    }
    drawChest(r, pose(t));
    drawEnd(r, t);
  }

  // the phone, first time: rises from below; at the end of bar 5 the camera dives into its screen
  if (phone1) {
    const rise = prog(t, PHONE_IN, PHONE_IN + 0.9, ease.outCubic);
    const dive = prog(t, DIVE[0], DIVE[1], ease.inCubic);
    const blur = (1 - rise) * 3;
    const s = 1 + dive * 3.2;
    const px = PHONE.x + (960 - PHONE.x) * dive, py = PHONE.y + (1 - rise) * 900 + (540 - PHONE.y) * dive + dive * 80;
    drawPhone(r, px, py, s, (1 - rise) * 0.12, blur, screenAt(SCREENS, b));
  }
  if (phone2) {
    const rise = prog(t, PHONE2_IN, PHONE2_IN + 0.7, ease.outCubic);
    const out = prog(t, PHONE2_OUT, PHONE2_OUT + 0.5, ease.inCubic);
    drawPhone(r, PHONE.x + (1 - rise) * 900, PHONE.y + out * 1100, 1, (1 - rise) * -0.1, (1 - rise) * 3, screenAt(SCREENS2, b));
  }
  drawWords(r, t);
  label(r, b < END.in ? 1 - prog(t, END.in - 0.5, END.in) : 0);
}

/** Motion-blur subframes per frame: more on the fast moments. */
export function samplesFor(frame: number, fps: number, full: number): number {
  const b = beatsAt(frame / fps);
  if (full <= 1) return 1;
  if ((b >= 4 && b < 16) || (b >= DIVE[0] && b < 24) || (b >= DROP && b < 32)) return full + 4;
  return full;
}
