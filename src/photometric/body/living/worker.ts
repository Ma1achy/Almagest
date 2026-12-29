/** Makes a planet's slow map, its cloud pages and the clouds' lumps away from the frame. */
import { billowBlock } from '../../planet/data';
import { globeOf } from './relief';
import { cloudPages, weatherMap, type CloudJob } from './weather';
import type { Planet } from './record';

/** `lumps`: the block of noise that all clouds share, and nothing else. */
export type LifeJob = { id: number; planet: Planet; radiusM: number; pages?: CloudJob; lumps?: true };
self.onmessage = ({ data: { id, planet, radiusM, pages, lumps } }: MessageEvent<LifeJob>) => {
  if (lumps) { self.postMessage({ id, lumps: billowBlock() }); return; }
  const globe = globeOf(planet, radiusM);
  self.postMessage(pages ? { id, pages: cloudPages(planet, globe, radiusM, pages) } : { id, globe, weather: weatherMap(planet, globe) });
};
