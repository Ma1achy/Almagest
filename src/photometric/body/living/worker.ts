/** Makes a planet's slow map, its cloud pages and the clouds' lumps away from the frame. */
import '../../../alien/ossar-code';
import '../../../reef/code';
import { billowBlock } from '../../planet/data';
import { globeOf } from './relief';
import { cloudPages, weatherMap, type CloudJob } from './weather';
import type { Planet } from './record';
import { riverMaps, type Maker } from '../../../ground/core';
import { riverOf } from './stream';

/** `lumps`: the block of noise that all clouds share, and nothing else. */
export type LifeJob = { id: number; planet: Planet; radiusM: number; pages?: CloudJob; lumps?: true; /** The surface of a river (stream.ts), and nothing else. */ river?: { maker: Maker; n: number; sideM: number } };
self.onmessage = ({ data: { id, planet, radiusM, pages, lumps, river } }: MessageEvent<LifeJob>) => {
  if (lumps) { self.postMessage({ id, lumps: billowBlock() }); return; }
  if (river) { self.postMessage({ id, river: riverOf(river.maker, riverMaps(river.maker, river.n, river.sideM)) }); return; }
  const globe = globeOf(planet, radiusM);
  self.postMessage(pages ? { id, pages: cloudPages(planet, globe, radiusM, pages) } : { id, globe, weather: weatherMap(planet, globe) });
};
