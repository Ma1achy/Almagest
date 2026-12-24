/** Makes a planet's slow map and its cloud pages away from the frame. */
import { globeOf } from './relief';
import { cloudPages, type CloudJob } from './weather';
import type { Planet } from './record';

export type LifeJob = { id: number; planet: Planet; radiusM: number; pages?: CloudJob };
self.onmessage = ({ data: { id, planet, radiusM, pages } }: MessageEvent<LifeJob>) => {
  const globe = globeOf(planet, radiusM);
  self.postMessage(pages ? { id, pages: cloudPages(planet, globe, radiusM, pages) } : { id, globe });
};
