import { patchLamps } from '../../../../../src/engine/simulate/light/patches';
import { assert, expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { stationLights, townLights } from '../../../../../src/engine/simulate/light/built';
import { surfaceLight } from '../../../../../src/engine/simulate/light/surface';
import { TWELVE_BANDS, gives } from '../../../../../src/makers/shared/light';
import type { Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';

const parts = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' };
const world = { address: placeKey(parts), moment: 0n };
const ground = { face: 0, level: 9, i: 14, j: 501 };
const townAddress = placeKey({ ...parts, thing: 'region/0/settlement/3' });
const shell = placeKey({ ...parts, body: 'A', thing: 'swarm/shell/0' });
const station = placeKey({ ...parts, thing: 'station' });
function providers(solarElevationDeg: number, surfacePresent: boolean, rockId = 'oceanic-basalt') {
  const radiusM = 6e6;
  const town = { townAddress, nightLightPowerW: 40000, wasteHeatPowerW: 100000,
    site: { centre: [0, 0], urbanRadiusM: 100, elevationM: 20, populationCount: 1000 } };
  const answers: Record<string, unknown> = {
    ground: { radiusM, at: () => succeeded({ rockId, normal: [1, 0, 0], heightM: 0 }) },
    waters: { at: () => succeeded({ surfacePresent, liquid: 'lava', warmthK: 1450, depthM: 50, surfaceLevelM: 50, iceCoverShare: 0 }) },
    weather: { at: () => succeeded({ solarElevationDeg, surfaceTemperatureK: 280 }) },
    life: { web: () => succeeded({ cover: { heightM: 17, share: .25 } }) },
    networks: { infrastructure: () => succeeded({ worldCiv: { causes: { radiusM } }, regions: [{ centreDir: [1, 0, 0], towns: [town] }] }) },
    works: { system: { bodies: [{ id: 'A', radius: 10 }] },
      light: { stars: [{ starId: 'A', temperatureK: 5600, naturalLuminosityW: 1e6, transmittedLuminosityW: 750000,
        thermal: [{ address: shell, radiusM: 200, temperatureK: 300, powerW: 250000 }] }], worlds: [] },
      stations: [{ activeHeatOutW: 12000, orbitState: { systemPositionM: [20, 30, 40] },
      record: { address: station, thermal: { radiatorTempK: 380, radiatorAreaM2: 10 } } }] },
  };
  return (async (name: string) => succeeded({ of: async () => succeeded(answers[name]) })) as Take;
}

it('uses the measured surface, sea and canopy areas and refuses an unknown rock', async () => {
  const address = placeKey({ ...parts, ground });
  const dry = await surfaceLight(providers(0, false), world, ground, address, false);
  const wet = await surfaceLight(providers(0, true), world, ground, address, false);
  const life = await surfaceLight(providers(0, false), world, ground, placeKey({ ...parts, ground, thing: 'canopy' }), true);
  assert.isTrue(dry.ok);
  assert.isTrue(wet.ok);
  assert.isTrue(life.ok);
  expect(dry.value.record).toMatchObject({ family: 'ground', surfaces: [expect.objectContaining({ temperatureK: 280, optics: expect.objectContaining({ material: 'basalt' }) })] });
  expect(wet.value.record).toMatchObject({ family: 'seas', surfaces: [expect.objectContaining({ temperatureK: 1450, name: 'Molten lava thermal surface emission' })] });
  expect(life.value.record).toMatchObject({ family: 'living-bodies', areaM2: dry.value.record.areaM2 / 4 });
  expect(await surfaceLight(providers(0, false, 'unknown'), world, ground, address, false))
    .toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
});

it('uses the network power at night and the station thermal balance without a fictitious hull', async () => {
  for (const elevation of [-15, 30]) {
    const town = await townLights(providers(elevation, false), world);
    assert.isTrue(town.ok);
    expect(town.value[0]).toMatchObject({ id: townAddress, positionAt: [6000020, 0, 0] });
    const emission = gives(town.value[0]!.address, 0n, TWELVE_BANDS[5]!);
    assert.isTrue(emission.ok);
    expect(emission.value.parts.some(part => part.name.includes('Street'))).toBe(elevation < 0);
  }
  const works = await stationLights(providers(-15, false), world);
  assert.isTrue(works.ok);
  const heat = gives(works.value.systemCandidates[0]!.address, 0n, TWELVE_BANDS[7]!);
  assert.isTrue(heat.ok);
  expect(heat.value.parts).toHaveLength(1);
  expect(heat.value.totalWatts).toBeGreaterThan(0);
  expect(heat.value.totalWatts).toBeLessThan(12000);
});

it('opens distinct patches as both emitters and reflectors, refusing overlaps and other bodies', async () => {
  const tile = placeKey({ ...parts, ground });
  const canopy = placeKey({ ...parts, ground, thing: 'canopy' });
  const parent = placeKey({ ...parts, ground: { ...ground, level: 8, i: 7, j: 250 } });
  const take = providers(0, false);
  const patches = await patchLamps(take, world, [canopy, tile, canopy]);
  assert.isTrue(patches.ok);
  expect(patches.value.candidates.map(c => c.id)).toEqual([tile, canopy]);
  expect(patches.value.reflectors.map(r => r.id)).toEqual([tile, canopy]);
  expect(await patchLamps(take, world, [tile, parent])).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(await patchLamps(take, world, [placeKey({ ...parts, body: 'A2', ground })])).toMatchObject({ ok: false });
});

it('names each collector shell with its heat and leaves the dimming of the star to its worked emission', async () => {
  const works = await stationLights(providers(-15, false), world);
  assert.isTrue(works.ok);
  const { systemCandidates, shells } = works.value;
  expect(systemCandidates.some(c => c.id === shell)).toBe(false);
  const source = shells.find(c => c.id === shell)!;
  const emitted = TWELVE_BANDS.reduce((sum, band) => {
    const reading = gives(source.address, 0n, band);
    assert.isTrue(reading.ok);
    return sum + reading.value.totalWatts;
  }, 0);
  expect(Math.abs(emitted / 250000 - 1)).toBeLessThan(.01);
});
