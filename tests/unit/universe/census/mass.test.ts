// A census galaxy brings its own mass and light by age (params.ages); what the engine draws from it must weigh and shine as the record says.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { drawnParams } from '../../../../src/makers/galaxy/catalogue/census-drawn';
import { galaxy } from '../../../../src/universe/census/galaxy';
import { pathOf } from '../../../../src/universe/census/population';
import { PRESETS } from '../../engine/views/measured';
import { galaxyInput, lightOfMass, stellarBudget } from '../../../../src/makers/galaxy/physics/galaxy-model';

const eight = JSON.parse(readFileSync('tools/objects/galaxy-census/eight.json', 'utf8')) as { what: string; hi: number; lo: number; halo: number; z: number; t: number; infall: number | null }[];
const record = (q: typeof eight[number]) => { const name = { hi: q.hi, lo: q.lo }; return galaxy({ name, path: pathOf(name, q.halo, q.z), t: q.t, infall: q.infall ?? undefined }); };

it.each(eight.map(q => [q.what, q] as const))('%s: stars, gas and light are those of its record', (_, q) => {
  const g = record(q), p = drawnParams(g), b = stellarBudget(p), i = galaxyInput(p, true), rare = Math.min(0.95, (g.hi + g.h2) / (g.hi + g.h2 + g.stars));
  expect(b.stellarMass / g.stars).toBeCloseTo(1, 6);
  expect(i.gasMass / (g.stars * rare / (1 - rare))).toBeCloseTo(1, 6);
  expect(b.bulgeLight + b.recentLight).toBeLessThanOrEqual(1);
  // discML and the shares give the mass back
  expect(((1 - b.bulgeLight) * b.discML * p.intrinsicLum1e6LsunR * 1e6) / ((1 - b.bulgeFraction) * g.stars)).toBeCloseTo(1, 6);
});
it('leaves every preset as it was: they carry no ages, and their mass still comes from their light', () => {
  for (const p of Object.values(PRESETS)) { expect(p.ages).toBeUndefined(); const b = stellarBudget(p as never); expect(lightOfMass(p as never, b.stellarMass).light / (p.intrinsicLum1e6LsunR * 1e6)).toBeCloseTo(1, 6); }
});
