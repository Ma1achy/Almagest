// Finds the two places of the benchmark that stand on the ground, by what they must meet, and keeps where they are (src/app/bench/surface-places.json):
//   npx vite-node --config vite.config.ts tools/bench/keep-surface-places.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { openCatalogue } from '../../src/universe/catalogue';
import { causesOn, find, meets, type SurfaceId, type SurfacePlace } from './surface-places';

const KEPT = new URL('../../src/app/bench/surface-places.json', import.meta.url);
const sky = openCatalogue(), kept = JSON.parse(readFileSync(KEPT, 'utf8')) as Record<SurfaceId, SurfacePlace>;
for (const id of ['ground', 'plants'] as const) {
  const at = await causesOn(id, sky), was = at(kept[id]);
  if (!meets(was, kept[id].wants)) kept[id] = find(at, kept[id].wants);
  console.log(id, 'was', was, 'is', kept[id], at(kept[id]));
}
writeFileSync(KEPT, `{\n${Object.entries(kept).map(([id, place]) => ` ${JSON.stringify(id)}: ${JSON.stringify(place)}`).join(',\n')}\n}\n`);
