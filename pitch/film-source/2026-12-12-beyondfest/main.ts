/**
 * «The forgotten chest» — the BeyondFest pitch intro (16:9, 1920×1080, 26.0 s). `run` is shared by the final film
 * (film.ts: 60 fps, full motion blur) and the preview (../2026-12-12-beyondfest-preview/film.ts: 1 sample).
 */
import { start, type Renderer } from '../../engine';
import { DIVE, END, FPS, FRAMES, frameOf } from './beat';
import { FONTS } from './lib';
import { draw, samplesFor } from './scene';

/** Hard cuts: one sample on their frame, so the subframes never print both sides at once. */
const CUTS = new Set([frameOf(DIVE[1]), frameOf(END.in)]);

export function run(o: { fps?: number; samples?: number } = {}): void {
  const fps = o.fps ?? FPS;
  const full = o.samples ?? 8;
  start({
    width: 1920,
    height: 1080,
    fps,
    frames: Math.round((FRAMES / FPS) * fps),
    fonts: [...FONTS],
    samples: (f: number) => (CUTS.has(Math.round((f / fps) * FPS)) ? 1 : samplesFor(f, fps, full)),
    draw(r: Renderer, t: number) {
      draw(r, t);
    },
  });
}
