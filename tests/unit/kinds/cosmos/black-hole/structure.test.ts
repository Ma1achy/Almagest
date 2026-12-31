import galaxy from '../../../../../src/makers/cosmos/galaxy/laws/plug';
import gas from '../../../../../src/makers/cosmos/galaxy/physics/nebular/plug';
import { lobeRadio } from '../../../../../src/makers/cosmos/holes/radio';
import { expect, it } from 'vitest';
import { feedingAt } from '../../../../../src/makers/cosmos/holes/feeding';
import { jetBendRg, jetRadiusRg, lobesOf } from '../../../../../src/makers/cosmos/holes/lobes';
import { gravityRadius } from '../../../../../src/universe/systems/stars/hole';
import { parsecM, kiloparsecM, solarMassKg } from '../../../../../src/core/physics/constants';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import type { Cell, WorldLevel } from '../../../../../src/engine/render/level/world';
import { heartAddress } from '../../../../../src/kinds/cosmos/black-hole/heart';
import holes from '../../../../../src/kinds/cosmos/black-hole/plug';
import ages from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { momentAtCosmicGyr } from '../../../../../src/universe/ages/cosmic-time';
import { NONE } from '../../../../../src/universe/common';
import { makeTestEye, sampleLevels } from '../../../engine/render/level/sample';
import { valueOf } from '../../../names/value';

it('adds the hot disc and two jets under their galaxy only in the requested view and budget', async () => {
  const universe = { seed: 1, how: NONE }, address = '10/24/-26/-27/0';
  const take = facesFor([holes, ages], universe)(holes);
  const moment = momentAtCosmicGyr(12.84);
  const command = await holes.verbs[0]!.answer({ ...universe, take, moment, address, flags: { structure: 'yes' }, args: [] });
  const data = valueOf(command);
  expect('annuli' in data && data.annuli!.some(row => row.temperatureK > 0 && row.heightM > 0)).toBe(true);
  const frame = childFrame(universeFrame(), { kind: 'galaxy', id: address, unitPc: 1 / parsecM });
  const eye = makeTestEye(frame, [0, 0, 1e13], moment);
  const view = 'black-holes/structure';
  let wake: () => void;
  const next = () => new Promise<void>(resolve => { wake = resolve; });
  let news = next();
  const world = await holes.world.open({ ...universe, take, cause: () => 0, wake: () => wake() });
  function render(active: boolean, budget: number) {
    const request = { ...eye, viewChanged: true, debug: { ...DEBUG, ...active && { system: view } } };
    world.begin?.(request);
    const levels = world.levels({ request, camera: eye.camera, bodies: null });
    const galaxies: WorldLevel<Cell> = {
      here: () => [{ address, galaxy: { address, frame }, distanceM: eye.at.offset[2] }],
      size: () => ({ distanceM: eye.at.offset[2], radiusM: parsecM, errorM: 0 }),
      children: () => [], attached: () => Object.keys(levels), flat: () => {},
    };
    return sampleLevels({ roots: ['galaxies'], levels: { galaxies, ...levels } }, eye, budget);
  }
  expect(render(false, 2).scene.lines.count).toBe(0);
  expect(render(true, 2).scene.patches.count).toBe(0);
  await news;
  expect(world.faults).toEqual([]);
  expect(render(true, 1).scene.lines.count).toBe(0);
  news = next();
  const jets = render(true, 2);
  const verticesPerSection = 2 * 4 * 2;
  expect(jets.scene.lines.count).toBeGreaterThan(verticesPerSection);
  expect(world.late).toEqual([heartAddress(address) + ' disc']);
  await news;
  const disc = render(true, 2);
  expect(world.faults).toEqual([]);
  expect(disc.reading.faults).toEqual([]);
  expect(disc.scene.patches.count).toBeGreaterThan(0);
  expect(world.late).toEqual([]);
  expect(render(false, 2).scene.patches.count).toBe(0);
  expect(world.about?.(heartAddress(address))).toBeUndefined();
}, 30000);

it('reads the ambient field at each lobe and reports missing gas', async () => {
  const universe = { seed: 1, how: NONE };
  const ask = { ...universe, moment: momentAtCosmicGyr(.22), address: heartAddress('10/24/-26/-27/0'), flags: { radio: 'yes' }, args: [] };
  const verb = holes.verbs[0]!;
  const take = facesFor([holes, ages, galaxy, gas], universe)(holes);
  const measured = await verb.answer({ ...ask, take });
  expect(measured.ok ? null : measured.error).toBeNull();
  const data = valueOf(measured);
  expect('radio' in data && data.radio).toHaveLength(2);
  if ('radio' in data && data.radio) {
    expect(data.radio[0]!.headPc).toBe(-data.radio[1]!.headPc);
    for (const head of data.radio) {
      expect(head.breakGHz).toBeGreaterThan(0);
      expect(valueOf(lobeRadio(head.headPc, head.magneticMicroG, 2, 0)).breakGHz)
        .toBeCloseTo(valueOf(lobeRadio(head.headPc, head.magneticMicroG, 1, 0)).breakGHz / 4, 10);
    }
  }
  expect(await verb.answer({ ...ask, moment: momentAtCosmicGyr(12.84), take }))
    .toMatchObject({ ok: false, error: { kind: 'nothing-there', what: 'gas in this cell' } });
  expect(await verb.answer({ ...ask, take: facesFor([holes, ages, galaxy], universe)(holes) }))
    .toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'gas-levels' } });
}, 30000);

it('loses high radio frequencies first as an injected electron population ages', () => {
  const young = valueOf(lobeRadio(1, 10, 10, 0));
  const old = valueOf(lobeRadio(1, 10, 50, 0));
  expect(old.bands.map(b => b.frequencyGHz)).toEqual([.15, 1.4, 8]);
  const fractions = old.bands.map(b => b.fractionOfFresh);
  expect(fractions[0]).toBeGreaterThan(fractions[1]!);
  expect(fractions[1]).toBeGreaterThan(fractions[2]!);
  old.bands.forEach((band, i) => {
    expect(band.fractionOfFresh).toBeGreaterThanOrEqual(0);
    expect(band.fractionOfFresh).toBeLessThan(young.bands[i]!.fractionOfFresh);
    expect(young.bands[i]!.fractionOfFresh).toBeLessThan(1);
  });
  expect(lobeRadio(1, -1, 10, 0)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('resolves the parabolic jet base, keeps a conical tip and leaves an unfed vacuum empty', () => {
  const start = feedingAt(.2, 1e6, 0, 0, 0);
  const end = feedingAt(.22, 1e6, 0, 0, 0);
  const gravityRadiusM = gravityRadius(solarMassKg * end.massSun);
  const empty = lobesOf([start, end], [0, 0, 1], gravityRadiusM, 0, 1);
  expect(empty).toMatchObject({ lengthKpc: 0, radiusKpc: 0, energyJ: 0 });
  expect(jetRadiusRg(jetBendRg / 2)).toBeGreaterThan(jetRadiusRg(jetBendRg) / 2);
  expect(jetRadiusRg(jetBendRg * 2)).toBe(2 * jetRadiusRg(jetBendRg));
  const fed = lobesOf([start, feedingAt(.22, 1e6, .1, 0, .01)], [0, 0, 1], gravityRadiusM, 1e9, 1);
  const lengthRg = fed.lengthKpc * kiloparsecM / gravityRadiusM;
  expect(fed.radiusKpc / fed.lengthKpc).toBeCloseTo(jetRadiusRg(lengthRg) / lengthRg, 12);
});
