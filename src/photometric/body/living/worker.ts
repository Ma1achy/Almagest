/** Makes a planet's slow map, its cloud pages and the clouds' lumps away from the frame. */
import { billowBlock } from '../../planet/data';
import { globeOf } from './relief';
import { cloudPages, weatherMap, type CloudJob } from './weather';
import type { Planet } from './record';
import type { Land } from '../land/relief';
import { landmarks } from '../land/landmarks';
import { takeMap, type MapNote } from './relief';
import { riverMaps, type Maker } from '../../../ground/core';
import { riverOf } from './stream';

/** `lumps`: the block of noise that all clouds share, and nothing else. */
/** The landmarks of a world with ground, dry ones too, from its slow map where it has one. */
export interface MarkJob { id: number; marks: { land: Land; radiusM: number; map: MapNote | null } }
export type LifeJob = { id: number; planet: Planet; radiusM: number; pages?: CloudJob; lumps?: true; /** The surface of a river (stream.ts), and nothing else. */ river?: { maker: Maker; n: number; sideM: number } };
self.onmessage = ({ data }: MessageEvent<LifeJob | MarkJob>) => {
  if ('marks' in data) { const { land, radiusM, map } = data.marks; if (map) takeMap(map); self.postMessage({ id: data.id, marks: landmarks(land, radiusM) }); return; }
  const { id, planet, radiusM, pages, lumps, river } = data;
  if (lumps) { self.postMessage({ id, lumps: billowBlock() }); return; }
  if (river) { self.postMessage({ id, river: riverOf(river.maker, riverMaps(river.maker, river.n, river.sideM)) }); return; }
  const globe = globeOf(planet, radiusM);
  self.postMessage(pages ? { id, pages: cloudPages(planet, globe, radiusM, pages) } : { id, globe, weather: weatherMap(planet, globe) });
};
