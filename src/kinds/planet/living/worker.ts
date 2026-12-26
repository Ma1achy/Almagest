/** Makes a planet's slow map, its cloud pages and the clouds' lumps away from the frame. */
import '../../../makers/alien/ossar-code';
import { billowBlock } from '../data';
import { madeHere, sheetHere, lightIn, type Asked, type InWater } from '../../../makers/sea/plan';
import { seaCore } from '../../../makers/sea/core';
import { globeOf } from './relief';
import { cloudPages, weatherMap, type CloudJob } from './weather';
import type { Planet } from './record';
import type { Land } from '../land/relief';
import { landmarks } from '../land/landmarks';
import { groundOf } from '../maps/ground';
import { takeMap, type MapNote } from './relief';
import { riverMaps, type Maker } from '../../../makers/ground/core';
import { riverOf } from './stream';

/** `lumps`: the block of noise that all clouds share, and nothing else. */
/** The landmarks of a world with ground, dry ones too, from its slow map where it has one. */
export interface MarkJob { id: number; marks: { land: Land; radiusM: number; map: MapNote | null } }
/** The ground of a whole world in one grid, for its maps. */
export interface GroundJob { id: number; ground: { land: Land; radiusM: number; map: MapNote | null } }
export type LifeJob = { id: number; planet: Planet; radiusM: number; pages?: CloudJob; lumps?: true; /** The sea it grows (sea-maker). */ sea?: Asked; /** The sheet its foam opens in. */ sheet?: true; /** The light of its water, by channel. */ light?: { water: InWater; shares: number[][] }; /** The surface of a river (stream.ts), and nothing else. */ river?: { maker: Maker; n: number; sideM: number } };
self.onmessage = ({ data }: MessageEvent<LifeJob | MarkJob | GroundJob>) => {
  if ('ground' in data) { const { land, radiusM, map } = data.ground; if (map) takeMap(map); self.postMessage({ id: data.id, ...groundOf(land, radiusM) }); return; }
  if ('marks' in data) { const { land, radiusM, map } = data.marks; if (map) takeMap(map); self.postMessage({ id: data.id, marks: landmarks(land, radiusM) }); return; }
  const { id, planet, radiusM, pages, lumps, sea, sheet, light, river } = data;
  if (lumps) { self.postMessage({ id, lumps: billowBlock() }); return; }
  if (sea) { const made = madeHere(sea); (self as unknown as { postMessage(m: unknown, give: Transferable[]): void }).postMessage({ id, made }, [made.amp.buffer, made.table.buffer, made.lie.buffer]); return; }
  if (sheet) { self.postMessage({ id, sheet: sheetHere() }); return; }
  if (light) { self.postMessage({ id, rows: seaCore.ask(c => lightIn(c, light.water, light.shares)) }); return; }
  if (river) { self.postMessage({ id, river: riverOf(river.maker, riverMaps(river.maker, river.n, river.sideM)) }); return; }
  const globe = globeOf(planet, radiusM);
  self.postMessage(pages ? { id, pages: cloudPages(planet, globe, radiusM, pages) } : { id, globe, weather: weatherMap(planet, globe) });
};
