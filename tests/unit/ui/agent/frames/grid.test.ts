import { woodland } from '../../../search/field/woodland';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { sceneDust, sceneField } from '../../../../../src/makers/cosmos/galaxy/physics/gas/birthplace';
import { fieldSite } from '../../../../../src/search/field/site';
import { fieldOf, readField } from '../../../../../src/search/fields';
import { visitFaces } from '../../../../../src/session/plug/visit-faces';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { NONE } from '../../../../../src/universe/common';
import { fieldGrid } from '../../../../../src/ui/field/grid/fields.dev';
import { parse } from '../../../../../src/ui/verbs.mjs';
const host = woodland(), { source } = host;
const take = visitFaces()({ seed: host.address.seed, how: host.address.how ?? NONE }, new UniverseChanges({ seed: host.address.seed })).take;

it('samples disc gas, dust, contrast and red light at the same point as the makers', async () => {
  const grid = await fieldGrid(host, 'galaxy', { grid: '3', region: 'plane:2,1,0,1' }, take);
  if (!grid.ok) throw Error(grid.error.say);
  const site = fieldSite(host, { discKpc: [1, 2, 0] });
  const at = (name: string) => Number(readField(fieldOf('galaxy.' + name), site));
  const [gas, dust, contrast, light] = grid.value.rows[0]!;
  expect(gas).toBe(at('HI') + at('H2'));
  expect(dust).toBe(at('dust'));
  expect(contrast).toBe(sceneField(sceneDust(host.disc()!))(site.scene(), 0));
  expect(light).toBeCloseTo([0, 1, 2, 3].reduce((sum, i) => sum + at('light' + i), 0));
  expect(grid.value.units.light).toBe('solar luminosities/kpc²');
});

it('uses catalogue density and measures a shared tide edge', async () => {
  const grid = await fieldGrid(host, 'web', parse(['dump', 'web', '--grid', '3', '--region', 'line:15,12,10,2']).flags, take);
  if (!grid.ok) throw Error(grid.error.say);
  const values = [13, 15, 17].map(x => source.sky.densityAt([x, 12, 10], source.growth));
  expect(grid.value.rows.flat()).toEqual(values);
  expect(grid.value.measures.density!.least).toBe(Math.min(...values));
  expect(grid.value.edge!.neighbour.samples).toBeGreaterThan(1);
  expect((await fieldGrid(host, 'web', { fields: 'height' }, take)).ok).toBe(false);
});

it('uses the ground level and direction requested and the actual surface mixture', async () => {
  const grid = await fieldGrid(host, 'world', { grid: '3', region: 'line:1,0.5,0,0.5', level: '1' }, take);
  if (!grid.ok) throw Error(grid.error.say);
  const site = fieldSite(host, { dir: [1, 0, 0], groundLevel: 1 });
  const mix = fieldOf('ground.matter').mix!(site)!;
  expect(grid.value.rows[0]).toEqual([readField(fieldOf('ground.height'), site), ...Array.from(mix.share)]);
  expect(grid.value.materials).toEqual(mix.names);
  expect(grid.value.edge!.level).toBe(1);
  expect((await fieldGrid(host, 'world', { level: '30' }, take)).ok).toBe(false);
});

it('closes a one-shot dump without starting late workers on the closed page', () => {
  const reply = spawnSync(process.execPath, ['tools/cli/almagest.mjs', 'dump', 'web', '--grid', '2', '--region', 'line:15,12,10,2', '--json'], { encoding: 'utf8' });
  expect(reply.status, reply.stderr.slice(-200)).toBe(0);
  expect(JSON.parse(reply.stdout)).toMatchObject({ ok: true, units: { density: 'ratio' }, summary: { samples: 2 } });
});

it('dumps a face-backed field through the processor twin with its units', () => {
  const field = 'universe.firstLightMicrowave';
  const reply = spawnSync(process.execPath, ['tools/cli/almagest.mjs', 'dump', 'web', '--on', 'twin', '--grid', '2', '--region', 'line:15,12,10,2', '--fields', field, '--json'], { encoding: 'utf8' });
  expect(reply.status, reply.stderr.slice(-400)).toBe(0);
  const answer = JSON.parse(reply.stdout);
  expect(answer).toMatchObject({ ok: true, units: { [field]: 'W/m²' }, summary: { samples: 2 } });
  expect(answer.data.rows[0][0]).toBeGreaterThan(0);
  expect(answer.data.rows[1]).toEqual(answer.data.rows[0]);
}, 60_000);
