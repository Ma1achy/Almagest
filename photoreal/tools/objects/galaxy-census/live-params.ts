// The eight galaxies of eight.json as parameters of the live renderer: npx vite-node tools/objects/galaxy-census/live-params.ts > params.json
// The names are fixed, so a before and an after show the same galaxies whatever the code between them did.
import { readFileSync } from 'node:fs';
import { drawnParams } from '../../../src/photometric/census/drawn';
import { galaxy } from '../../../src/photometric/census/galaxy';
import { pathOf } from '../../../src/photometric/census/population';
const list = JSON.parse(readFileSync(new URL('eight.json', import.meta.url), 'utf8')) as { what: string; hi: number; lo: number; halo: number; z: number; t: number; infall: number | null }[];
console.log(JSON.stringify(list.map(p => {
  const name = { hi: p.hi, lo: p.lo }, g = galaxy({ name, path: pathOf(name, p.halo, p.z), t: p.t, infall: p.infall ?? undefined });
  return { name: p.what, view: p.what === 'edge' ? 87 : 55, params: drawnParams(g), kind: g.kind, stars: g.stars, sfr: g.sfr, light: g.light, seen: g.seen };
})));
