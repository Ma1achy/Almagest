import { answering } from '../../../core/workers/spawn';
import { searchCatalogueHere } from '../../../universe/catalogue/here';
import type { GridAsk } from './asked.dev';

searchCatalogueHere();
self.onmessage = answering(async ({ data }: MessageEvent<GridAsk>) => {
  const { gridOf } = await import('./asked.dev');
  self.postMessage(await gridOf(data));
});
