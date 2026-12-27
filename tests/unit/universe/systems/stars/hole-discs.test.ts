/** The study's three discs as settings of one record: chosen, saved, and made by the core with the study's own numbers. */
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { discOf, makeTables, useCore } from '../../../../../src/kinds/black-hole/index';
import { HEAD, ROW } from '../../../../../src/kinds/black-hole/rows';
import { DISCS, holeSystem, type DiscState } from '../../../../../src/universe/systems/stars/hole';
import { allowed, edited, values } from '../../../../../src/universe/systems/edit';
import { PLACES } from '../../../../../src/ui/place/index';

beforeAll(() => { const b = readFileSync(new URL('../../../../../src/kinds/black-hole/hole-disc.wasm', import.meta.url)); useCore(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });
const known = readFileSync(new URL('../../../../../src/kinds/black-hole/core/tests/known4.txt', import.meta.url), 'utf8').split('\n').map(l => l.split(' '));

it.each(['thin', 'opaque', 'thick'] as DiscState[])('makes the %s disc with the numbers of the study', async state => {
  const d = DISCS[state], o = (await makeTables(discOf(state, d.massSun, d.eddington, 1))).rows(), rows = known.filter(l => l[0] === `${state}.row`);
  expect(rows).toHaveLength(14);
  for (const [, i, ...v] of rows) {
    const at = 4 * ROW.radius + 12 * Number(i), of = [o[at]!, o[at + 1]!, o[at + 4]!, o[at + 7]!, o[at + 3]!, o[at + 5]!];
    of.forEach((x, k) => expect(Math.abs(x - Number(v[k])), `row ${i}, column ${k}`).toBeLessThan(2e-5 * Math.max(1, Math.abs(Number(v[k])))));
  }
  const f = known.find(l => l[0] === `${state}.F`)!.slice(1).map(Number), head = (n: (typeof HEAD)[number]) => o[HEAD.indexOf(n)]!;
  expect([head('cells'), head('slope'), head('born'), head('tall'), head('haze'), head('lean')].map(x => Number(x.toPrecision(5)))).toEqual([f[2], f[4], f[14], f[7], f[17], f[29]]);
});
// Rows of the study's own program (cloud/disc-volume-3, model.py `Disc` with the numbers of jobs/others.json), at spin 0 for both: the light's paths here know none, and the study's had .5 and .7.
const known3 = readFileSync(new URL('../../../../../src/kinds/black-hole/core/tests/known3.txt', import.meta.url), 'utf8').split('\n').map(l => l.split(' '));
it.each(['torn', 'hot'] as DiscState[])('makes the %s disc with the numbers of the study', async state => {
  const d = DISCS[state], o = (await makeTables(discOf(state, d.massSun, d.eddington, 1))).rows(), rows = known3.filter(l => l[0] === `${state}.row`); expect(rows).toHaveLength(14);
  for (const [, i, ...v] of rows) { const at = 4 * ROW.radius + 12 * Number(i); [o[at]!, o[at + 1]!, o[at + 4]!, o[at + 7]!, o[at + 3]!, o[at + 5]!].forEach((x, k) => expect(Math.abs(x - Number(v[k])), `row ${i}, column ${k}`).toBeLessThan(2e-5 * Math.max(1, Math.abs(Number(v[k]))))); }
  const f = known3.find(l => l[0] === `${state}.F`)!.slice(1).map(Number), head = (n: (typeof HEAD)[number]) => Number(o[HEAD.indexOf(n)]!.toPrecision(5));
  expect([head('cells'), head('slope'), head('warp'), head('tall'), head('ridge'), head('calm'), head('born'), head('hump'), head('haze'), head('tear'), head('soft')]).toEqual([f[2], f[4], f[5], f[7], f[8], f[10], f[14], f[16], f[17], f[20], f[25]]);
});
it('lets the disc be chosen, and nothing that is not one', () => {
  const s = holeSystem({ seed: 1, mass: 4.5e10, age: 10, metals: 0, fed: DISCS.thin.eddington });
  expect(values(s, 'A').find(v => v.path === 'A.fed.disc')?.value).toBe('thin');
  expect(edited(s, { 'A.fed.disc': 'thick' }).bodies[0]!.fed!.disc).toBe('thick');
  for (const bad of ['flat', 'constructor', '', 1]) expect(allowed(s, 'A.fed.disc', bad)).toBe(false);
});
it('has a place for each of them', () => { for (const state of Object.keys(DISCS) as DiscState[]) expect(PLACES.some(p => p.kind === 'Black hole' && (p.system.disc ?? 'thin') === state && p.system.fed === DISCS[state].eddington)).toBe(true); });
