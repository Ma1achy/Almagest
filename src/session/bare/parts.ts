import type { BareParts } from '../../engine/bare-choice';
import type { BitmapFont } from '../../engine/flat-scene';
import { groundHeld } from './held-ground';

export const bareParts = (font: BitmapFont): BareParts => ({
  font, ...groundHeld,
  worker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
});
