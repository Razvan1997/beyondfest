/**
 * «Beneficii» — the organizer plays his festival (16:9, 1920×1080, 60 fps, 28.125 s = 60 beats at 128 BPM).
 * The Romanian fonts (InterRO, MonoRO, latin + latin-ext) are loaded BEFORE start(): the house 'latin' subsets lack ă ș ț.
 */
import { start, type Renderer } from '../../engine';
import { FPS, FRAMES } from './beat';
import { loadRomanianFonts } from './lib';
import { draw, samplesFor } from './scene';

export function run(o: { fps?: number; samples?: number } = {}): void {
  const fps = o.fps ?? FPS;
  const full = o.samples ?? 5;
  void loadRomanianFonts().then(() =>
    start({
      width: 1920,
      height: 1080,
      fps,
      frames: Math.round((FRAMES / FPS) * fps),
      fonts: [],
      samples: (f: number) => samplesFor(f, fps, full),
      draw(r: Renderer, t: number) {
        draw(r, t);
      },
    }),
  );
}
