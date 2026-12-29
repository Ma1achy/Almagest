import { answering } from '../../../core/workers/spawn';
import type { GridAsk } from './asked.dev';

self.onmessage = answering(async ({ data }: MessageEvent<GridAsk>) => {
  const { gridOf } = await import('./asked.dev');
  self.postMessage(await gridOf(data));
});
