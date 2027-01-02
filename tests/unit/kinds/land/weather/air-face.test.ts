import { expect, it } from 'vitest';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import plug from '../../../../../src/kinds/land/planet/living/air/plug';
import { dirAsked } from '../../../../../src/search/place-asked';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { savingFor } from '../../../../../src/session/saving/registry';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import type { Result, Fault } from '../../../../../src/core/result';

function valueOf<T>(answer: Result<T, Fault>): T {
  expect(answer.ok, answer.ok ? '' : JSON.stringify(answer.error)).toBe(true);
  return answer.ok ? answer.value : expect.fail(answer.error.kind);
}

const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const universe = { seed: 11, how: NONE };
const moment = steps(43200);

it('answers for the dated air over Fenoel and keeps ray order out of the answer', async () => {
  const saving = savingFor(new UniverseChanges(universe), plugs).plug;
  const take = facesFor([...plugs, saving], universe)(plug);
  const air = valueOf(await atPlace(take, 'air', { address, moment }));
  const direction = valueOf(dirAsked(['-48.42435', '-156.01211']));
  const spot = { direction: [...direction] as [number, number, number], heightM: 50, cellM: 500 };
  expect(air.at({ ...spot, cellM: 0 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  const column = valueOf(air.at(spot));
  expect(column.scaleM).toBeGreaterThan(0);
  expect(column.topM).toBeGreaterThan(column.scaleM);
  const view = valueOf(column.open());
  expect(view.lamps.length).toBeGreaterThan(0);
  expect(view.bandToRgb).toHaveLength(4);
  expect(view.volume.topM).toBeCloseTo(column.topM, 3);
  expect(view.volume.opticalProfile?.length).toBeGreaterThan(100);
  expect(view.volume.cells?.width).toBeGreaterThan(0);
  expect(view.surface.skyWm2Um).toHaveLength(4);
  expect(view.emission.nightWm2SrUm).toHaveLength(4);
  expect(view.sky.sweeps).toBeGreaterThan(1);
  expect(view.cells.sweeps).toBeGreaterThan(0);
  const up = valueOf(view.rays(Float32Array.of(0, 0, 1), 0.002));
  const pair = valueOf(view.rays(Float32Array.of(1, 0, 0, 0, 0, 1), 0.002));
  expect(up.radianceWm2SrUm).toEqual(pair.radianceWm2SrUm.slice(4));
  expect(up.transmission!.every(t => t >= 0 && t <= 1)).toBe(true);
  expect(view.rays(Float32Array.of(0, 0, 0), 0.002).ok).toBe(false);
}, 180000);

it('exposes the air controls, checks, map and overlay through the same face', async () => {
  const saving = savingFor(new UniverseChanges(universe), plugs).plug;
  const take = facesFor([...plugs, saving], universe)(plug);
  const request = { ...universe, address, moment, take };
  const answer = plug.verbs[0]!.answer;
  const args = [address, '0', '0'];
  expect(await answer({ ...request, args, flags: { distance: '100', ray: '0,0,0' } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(await answer({ ...request, args, flags: { distance: '100', frame: '1.5,2,3' } })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  const check = await plug.doctor(request, take);
  expect(check).toMatchObject({ state: 'healthy' });
  const fields = await plug.fields.open();
  expect(fields.map(f => f.id)).toEqual(['planet.airScale', 'planet.airHaze']);
  expect(fields[0]!.from).toBeDefined();
  const air = valueOf(await atPlace(take, 'air', request));
  const { columnPanel } = await import('../../../../../src/engine/render/light/sky/column');
  const panel = valueOf(columnPanel(air, address));
  expect(panel.data).toMatchObject({ scaleM: valueOf(air.at({ direction: [1, 0, 0], cellM: 100 })).scaleM });
  const ray = valueOf(await answer({ ...request, args, flags: { distance: '100', height: '20', why: '1' } }));
  const image = valueOf(await answer({ ...request, args, flags: { distance: '100', height: '20', frame: '4,3,4' } }));
  expect(image).toMatchObject({ camera: { width: 4, height: 3 }, linearRgbCdM2: expect.any(Array) });
  expect((image as { linearRgbCdM2: number[] }).linearRgbCdM2).toHaveLength(36);
  expect(ray).toMatchObject({ bandsUm: [0.429, 0.473, 0.561, 0.627], transmission: expect.any(Array), why: expect.any(Array) });
}, 180000);

it('serves airless worlds, thin atmospheres and gas giants from the seeded catalogue', async () => {
  const { FieldSource } = await import('../../../../../src/search/field/site');
  const { catalogueAddress } = await import('../../../../../src/universe/catalogue/address');
  const { placeKey } = await import('../../../../../src/universe/address/place-key');
  const { written } = await import('../../../../../src/universe/time/clock');
  const saving = savingFor(new UniverseChanges(universe), plugs).plug;
  const take = facesFor([...plugs, saving], universe)(plug);
  const sky = new FieldSource(universe.seed);
  const galaxy = '10/263/248/270/0', site = { galaxy: valueOf(catalogueAddress(galaxy)), ticks: written(moment) };
  let airless: string | undefined, thin: string | undefined, giant: string | undefined;
  for (let n = 24222; n < 24300 && !(airless && thin && giant); n++) {
    const star: [number, number, number, number, number] = [0, 0, 0, 0, n];
    const system = sky.host({ ...site, star }).system();
    if (!system) continue;
    for (const body of system.bodies) {
      if (body.kind !== 'planet') continue;
      const addr = placeKey({ galaxy, star, body: body.id });
      const isGiant = body.make === 'giant' || body.make === 'neptune';
      if (!airless && !isGiant && body.air === 0) airless = addr;
      if (!thin && !isGiant && body.air > 0 && body.air <= 15000) thin = addr;
      if (!giant && isGiant) giant = addr;
    }
  }
  expect(airless).toBeDefined();
  const bareAir = valueOf(await atPlace(take, 'air', { address: airless!, moment }));
  const bareCol = valueOf(bareAir.at({ direction: [1, 0, 0], cellM: 500, heightM: 20 }));
  expect(bareCol.pressurePa).toBe(0);
  expect(bareCol.scaleM).toBe(0);
  const bareView = valueOf(bareCol.open());
  expect(valueOf(bareView.rays(Float32Array.of(0, 0, 1), 0.001)).transmission).toEqual(Float32Array.of(1, 1, 1, 1));
  expect(await plug.doctor({ ...universe, address: airless!, moment }, take)).toMatchObject({ state: 'healthy' });

  if (thin) {
    const thinAir = valueOf(await atPlace(take, 'air', { address: thin, moment }));
    const thinCol = valueOf(thinAir.at({ direction: [1, 0, 0], cellM: 500, heightM: 20 }));
    expect(thinCol.pressurePa).toBeGreaterThan(0);
    expect(thinCol.scaleM).toBeGreaterThan(0);
    const thinView = valueOf(thinCol.open());
    expect(valueOf(thinView.rays(Float32Array.of(0, 0, 1), 0.002)).radianceWm2SrUm.every(Number.isFinite)).toBe(true);
  }

  expect(giant).toBeDefined();
  const giantAir = valueOf(await atPlace(take, 'air', { address: giant!, moment }));
  const giantCol = valueOf(giantAir.at({ direction: [1, 0, 0], cellM: 500, heightM: 20 }));
  expect(giantCol.scaleM).toBeGreaterThan(0);
  const giantView = valueOf(giantCol.open());
  expect(valueOf(giantView.rays(Float32Array.of(0, 0, 1), 0.002)).radianceWm2SrUm.every(Number.isFinite)).toBe(true);
}, 180000);
