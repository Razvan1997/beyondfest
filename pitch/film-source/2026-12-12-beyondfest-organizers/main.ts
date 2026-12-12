/**
 * «Put the crowd where you want it» — the BeyondFest pitch film for festival organizers (16:9, 1920×1080, 28.0 s).
 * `run` is shared by the final film (film.ts: 60 fps, full motion blur) and the preview (…-preview/film.ts).
 */
import { start, type Renderer } from '../../engine';
import { FPS, FRAMES } from './beat';
import { FONTS } from './lib';
import { draw, samplesFor } from './scene';

export function run(o: { fps?: number; samples?: number } = {}): void {
  const fps = o.fps ?? FPS;
  const full = o.samples ?? 8;
  start({
    width: 1920,
    height: 1080,
    fps,
    frames: Math.round((FRAMES / FPS) * fps),
    fonts: [...FONTS],
    samples: (f: number) => samplesFor(f, fps, full),
    draw(r: Renderer, t: number) {
      draw(r, t);
    },
  });
}
