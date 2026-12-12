/**
 * THE CHARACTER: the REAL AR chest (sprites rendered from client/src/play/models/Chest.tsx at 17 lid angles) with a
 * drawn face. The lid lifts like eyelids: the eyes live in the gap. With the lid wide open the eyes sit on the inside of
 * the lid. The lock plate is the mouth. Sprite coordinates below are pixels of the 1024×1024 sprite (measured on a grid).
 */
import { clamp, type Renderer } from '../../engine';
import { arcEyeTex, beamTex, chestSprite, glowTex, mouthTex, nearestLid } from './lib';

/** The floor point of the sprite (bottom centre of the chest) and the measured face anchors. */
const FOOT = { x: 510, y: 825 };
const GAP_EYES = { lx: 425, rx: 590, rimY: 600 };
const LID_EYES = { lx: 468, rx: 634, y: 408 };
const LOCK = { x: 473, y: 674 };

export interface ChestPose {
  /** floor point in world px */
  x: number;
  y: number;
  /** drawn width of the 1024 sprite, px */
  size: number;
  /** lid angle in degrees (0 closed … 110 open) */
  lid: number;
  /** extra squash (+) / stretch (−), 0 = none */
  squash?: number;
  rot?: number;
  /** eyes: 0 closed … 1 open */
  eyes?: number;
  /** where the pupils look, −1..1 */
  lookX?: number;
  lookY?: number;
  /** 'open' | 'happy' (arcs) | 'wink' (left open, right arc) */
  eyeKind?: 'open' | 'happy' | 'wink';
  mouth?: 'none' | 'o' | 'frown' | 'grin' | 'smile' | 'flat';
  mouthOpen?: number;
  /** its own light, 0..1 */
  beam?: number;
  opacity?: number;
  brightness?: number;
  /** a drop of sweat (exhausted), 0..1 */
  sweat?: number;
}

export function drawChest(r: Renderer, p: ChestPose): void {
  const k = p.size / 1024;
  const sq = p.squash ?? 0;
  const sx = 1 + 0.5 * sq, sy = 1 - sq;
  const op = p.opacity ?? 1;
  const br = p.brightness ?? 1;
  const deg = nearestLid(clamp(p.lid, 0, 110));
  /** a sprite point → offset from the floor point, with the squash */
  const at = (u: number, v: number): [number, number] => [(u - FOOT.x) * k * sx, (v - FOOT.y) * k * sy];

  r.group({ x: p.x, y: p.y, rotZ: p.rot ?? 0 }, () => {
    // its own light: a warm beam out of the open lid (additive, under the sprite so the lid edge stays clean)
    const beam = p.beam ?? 0;
    if (beam > 0.001) {
      const [bx, by] = at(512, 600);
      r.quad({ tex: beamTex(r), x: bx, y: by, w: 420 * k * 1.6, h: 1500 * k, ax: 0.5, ay: 1, opacity: 0.55 * beam * op, blend: 'add', tint: '#ffe7a3', tintMix: 1 });
      r.quad({ tex: glowTex(r), x: bx, y: by - 40 * k, w: 900 * k, h: 520 * k, opacity: 0.35 * beam * op, blend: 'add', tint: '#ffd98a', tintMix: 1 });
    }
    // silhouette shadow on the floor, then the chest
    r.quad({ tex: glowTex(r), x: 0, y: 6 * k, w: 640 * k * sx, h: 120 * k, opacity: 0.55 * op, tint: '#000000', tintMix: 1 });
    r.image(chestSprite(deg), { x: 0, y: 0, w: 1024 * k, h: 1024 * k, ax: FOOT.x / 1024, ay: FOOT.y / 1024, scaleX: sx, scaleY: sy, opacity: op, brightness: br });

    // ── the eyes ──
    const eyes = clamp(p.eyes ?? 1);
    const kind = p.eyeKind ?? 'open';
    const lx = (p.lookX ?? 0), ly = (p.lookY ?? 0);
    const drawEye = (cx: number, cy: number, w: number, h: number, arc: boolean) => {
      const [ex, ey] = at(cx, cy);
      if (arc) {
        r.quad({ tex: arcEyeTex(r), x: ex, y: ey, w: w * 1.25 * k, h: w * 1.25 * k, opacity: op });
        return;
      }
      const eh = h * k * sy * Math.max(0.08, eyes);
      r.quad({ tex: glowTex(r), x: ex, y: ey, w: w * 2.2 * k, h: h * 2.0 * k, opacity: 0.18 * op * eyes, blend: 'add', tint: '#fff6d6', tintMix: 1 });
      r.quad({ color: '#ffffff', x: ex, y: ey, w: w * k * sx, h: eh, radius: Math.min(w * k * sx, eh) / 2, opacity: op });
      if (eyes > 0.25) {
        const pw = w * 0.46 * k, ph = Math.min(pw, eh * 0.62);
        r.quad({ color: '#111216', x: ex + lx * w * 0.22 * k, y: ey + ly * h * 0.16 * k * eyes, w: pw, h: ph, radius: Math.min(pw, ph) / 2, opacity: op });
        r.quad({ color: '#ffffff', x: ex + lx * w * 0.22 * k + pw * 0.2, y: ey + ly * h * 0.16 * k - ph * 0.2, w: pw * 0.3, h: pw * 0.3, radius: pw * 0.15, opacity: op * 0.9 });
      }
    };
    if (deg >= 6 && deg <= 36) {
      const gap = 240 * Math.sin((deg * Math.PI) / 180);
      const h = Math.min(54, gap * 0.82), cy = GAP_EYES.rimY - gap * 0.44;
      drawEye(GAP_EYES.lx, cy, 58, h, kind === 'happy');
      drawEye(GAP_EYES.rx, cy, 58, h, kind !== 'open');
    } else if (deg >= 66) {
      drawEye(LID_EYES.lx, LID_EYES.y, 74, 88, kind === 'happy');
      drawEye(LID_EYES.rx, LID_EYES.y, 74, 88, kind !== 'open');
    }

    // ── the mouth, on the lock plate ──
    const m = p.mouth ?? 'none';
    if (m !== 'none') {
      const [mx, my] = at(LOCK.x, LOCK.y + 6);
      const mo = p.mouthOpen ?? 1;
      r.quad({ color: '#ffd43b', x: mx, y: my - 2 * k, w: 74 * k * sx, h: 82 * k * sy, radius: 8 * k, opacity: op }); // covers the keyhole
      r.quad({ tex: mouthTex(r, m), x: mx, y: my, w: 96 * k * sx, h: 96 * k * sy * (m === 'o' ? 0.4 + 0.6 * mo : 1), opacity: op });
    }

    // ── a drop of sweat ──
    const sw = p.sweat ?? 0;
    if (sw > 0.01) {
      const [dx, dy] = at(790, 330);
      r.quad({ color: '#9fd8ff', x: dx, y: dy, w: 26 * k * 1.6, h: 38 * k * 1.6, radius: 13 * k * 1.6, opacity: op * sw });
    }
  });
}
