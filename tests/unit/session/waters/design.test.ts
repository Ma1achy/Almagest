import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import watersPlug from '../../../../src/session/waters/plug';
import { openWaterLight } from '../../../../src/session/waters/light';
import { designNamed } from '../../../../src/session/worlds/design';
import { designWaters } from '../../../../src/session/worlds/design/waters';
import { siteOf, there } from '../../../../src/makers/land/planet-sites/site-place';
import { recordedSite } from '../../../../src/makers/land/terrain/site';
import { PAINT_UM } from '../../../../src/makers/land/planet-sites/land/paint';
import { unit } from '../../../../src/core/math/vec';
import { steps } from '../../../../src/universe/time/clock';

it('fills the basin of a hot spring to the level its land keeps, hot and tinted by its own water, and leaves the bank dry', async () => {
  const design = designNamed('kind-spring-air')!, body = design.scene.spheres.find(s => s.id === design.body)!;
  const opened = await designWaters({ address: design.address, moment: steps(0) }, design, design.body);
  if (!opened.ok) throw new Error(JSON.stringify(opened.error));
  const place = recordedSite(siteOf(body.land!.made)!.site, PAINT_UM);
  const read = (x: number, y: number) => {
    const direction = unit(there({ R: body.radiusM, from: [0, 0] }, x, y, 0));
    expect(place.flat(direction).slice(0, 2).map(v => Math.round(v as number))).toEqual([x, y]);
    const water = opened.value.at({ direction, cellM: 0.5 });
    if (!water.ok) throw new Error(JSON.stringify(water.error));
    return water.value;
  };
  const started = performance.now(), pool = read(0, 52), bank = read(0, 0);
  console.log({ ms: performance.now() - started, depthM: pool.depthM, warmthK: pool.warmthK, waves: pool.wave.significantHeightM, ...pool.column.optics, bandIrradianceWm2: 0, bandWavelengthsNm: 0 });
  expect(pool.bodyKind).toBe('pool');
  expect(pool.surfaceLevelM).toBeCloseTo(60, 1);
  expect(pool.depthM).toBeGreaterThan(8);
  expect(pool.warmthK).toBeGreaterThan(340);
  const [red, , blue] = pool.column.optics.deepReflectanceLms;
  expect(blue).toBeGreaterThan(4 * red);
  expect(bank.surfacePresent).toBe(false);
  expect(bank.stillLevelM).toBeCloseTo(60, 6);
  let beds = 0;
  const bedM = place.standing!.bedM;
  place.standing!.bedM = (x, y, fp) => { beds++; return bedM(x, y, fp); };
  for (let x = -40; x < 40; x++) read(x, -20);
  place.standing!.bedM = bedM;
  expect(beds, 'A page of dry bank asks only whether it lies in the basin').toBe(0);
});

it('reads the light entering the pool of a design through the faces the waters name', async () => {
  const design = designNamed('kind-spring-air')!, asked = { address: design.address, moment: steps(0) }, declared: readonly string[] = watersPlug.reads;
  const sky: unknown[] = [];
  const light = { of: async () => succeeded({ overDesign: (_: unknown, given: unknown) => { sky.push(given); return { incident: () => failed({ kind: 'not-in-yet', face: 'light', asker: 'the test' }) }; } }) };
  const opened = await openWaterLight((async (face: string) => {
    if (!declared.includes(face)) throw new Error('the waters never named ' + face);
    return face === 'light' ? succeeded(light) : failed({ kind: 'not-in-yet', face, asker: 'the test' });
  }) as never, asked);
  expect(opened.ok).toBe(true);
  expect(sky).toHaveLength(1);
  expect(sky[0]).toMatchObject({ stars: [{ temperatureK: expect.any(Number) }], air: { kind: 'air-windows' } });
});

it('ruffles the sea before the basalt columns as much as its land keeps, and leaves a spring nearly still', async () => {
  const slopes = async (id: string, x: number, y: number) => {
    const design = designNamed(id)!, body = design.scene.spheres.find(s => s.id === design.body)!;
    const opened = await designWaters({ address: design.address, moment: steps(0) }, design, design.body);
    if (!opened.ok) throw new Error(JSON.stringify(opened.error));
    const water = opened.value.at({ direction: unit(there({ R: body.radiusM, from: [0, 0] }, x, y, 0)), cellM: 0.02 });
    if (!water.ok) throw new Error(JSON.stringify(water.error));
    return water.value.wave.totalSlopeVariance;
  };
  // source: cloud/land-kinds render.ts pool, 0.0212 at a wave of 0.035
  const sea = await slopes('kind-column-coast', 0, 150);
  expect(sea).toBeGreaterThan(0.012);
  expect(sea).toBeLessThan(0.03);
  expect(await slopes('kind-spring-air', 0, 52)).toBeLessThan(0.5 * sea);
});

it('carries the far swell of an open sea of the original', async () => {
  const design = designNamed('kind-sea-breeze')!, opened = await designWaters({ address: design.address, moment: steps(0) }, design, design.body);
  if (!opened.ok) throw new Error(JSON.stringify(opened.error));
  const water = opened.value.at({ direction: unit(there({ R: 6.371e6, from: [0, 0] }, 0, 0, 0)), cellM: 0.02 });
  if (!water.ok) throw new Error(JSON.stringify(water.error));
  const { wave } = water.value;
  expect(wave.swellSignificantHeightM).toBeCloseTo(0.8, 1);
  expect(wave.modes.filter(m => Math.abs(2 * Math.PI / m.kPerM / 120 - 1) < 0.2).length).toBeGreaterThanOrEqual(12);
});
