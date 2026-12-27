import type { BitmapFont } from '../../engine/flat-scene';
import { groundHeld } from '../bare/held-ground';
import { StageRenderer, type StageParts } from './renderer';

export const bareParts = (font: BitmapFont): StageParts => ({
  font, ...groundHeld, Renderer: StageRenderer,
  worker: () => new Worker(new URL('./stage.worker.ts', import.meta.url), { type: 'module' }),
});
