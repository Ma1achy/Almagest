import { assert, describe, expect, it } from 'vitest';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';
import { steps } from '../../../../../src/universe/time/clock';
import { emitterGives, emitterTakes, surfaceSpotRadianceAt } from '../../../../../src/makers/shared/light/adapters/emit';
import { nuOfUm } from '../../../../../src/core/physics/light/spectrum/domain';
import {
  FUEL_PROFILES,
  ashPlumeLitFromBelowEmitter,
  buildFireEmitters,
  lavaCoolingStateAt,
  lavaEmittersFromEruption,
  lavaFissureEmitter,
  lavaFlowEmitter,
  lavaFountainEmitter,
  lavaLakeEmitter,
  lavaTubeSkylightEmitter,
  magmaWorldPatchEmitter,
  pillowLavaEmitter,
} from '../../../../../src/makers/shared/fire';

const VIS = TWELVE_BANDS[5]!;
const NIR = TWELVE_BANDS[6]!;
const MIR = TWELVE_BANDS[7]!;

describe('fire makers across fuels, wind, rain and oxygen', () => {
  it('produces distinct spectra for wood, grass, peat, oil-seep and natural-gas fires and responds to wind, rain and oxygen', () => {
    const base = {
      address: 'world:fire:0',
      seed: 17,
      areaM2: 40,
      fuelKgM2: 12,
      windMS: 4,
      rainMmH: 0,
      relativeHumidity: 0.45,
      oxygenShare: 0.21,
      ambientK: 290,
      startMoment: 0n,
    };

    const visByFuel: Record<string, number> = {};
    for (const [id, fuel] of Object.entries(FUEL_PROFILES)) {
      const built = buildFireEmitters({ ...base, fuel }, steps(120));
      assert.isTrue(built.ok);
      expect(built.value.state.active, id).toBe(true);
      const vis = emitterGives(built.value.fire, steps(120), VIS, { windMS: 4 });
      const mir = emitterGives(built.value.fire, steps(120), MIR, { windMS: 4 });
      assert.isTrue(vis.ok);
      assert.isTrue(mir.ok);
      expect(vis.value.totalWatts, `${id} vis`).toBeGreaterThan(0);
      expect(mir.value.totalWatts, `${id} mir`).toBeGreaterThan(0);
      visByFuel[id] = vis.value.totalWatts;
    }

    expect(visByFuel['oil-seep']!).toBeGreaterThan(visByFuel.peat!);

    const calm = buildFireEmitters({ ...base, fuel: FUEL_PROFILES.wood, windMS: 0 }, steps(120));
    const windy = buildFireEmitters({ ...base, fuel: FUEL_PROFILES.wood, windMS: 14 }, steps(120));
    const drenched = buildFireEmitters({ ...base, fuel: FUEL_PROFILES.wood, rainMmH: 25 }, steps(120));
    const lowO2 = buildFireEmitters({ ...base, fuel: FUEL_PROFILES.wood, oxygenShare: 0.10 }, steps(120));
    assert.isTrue(calm.ok);
    assert.isTrue(windy.ok);
    assert.isTrue(drenched.ok);
    assert.isTrue(lowO2.ok);
    expect(windy.value.state.vigour).toBeGreaterThan(calm.value.state.vigour);
    expect(drenched.value.state.active).toBe(false);
    expect(lowO2.value.state.active).toBe(false);
    expect(windy.value.smokePlume).toBeDefined();
    const plumeVis = emitterGives(windy.value.smokePlume!, steps(120), VIS);
    assert.isTrue(plumeVis.ok);
    expect(plumeVis.value.totalWatts).toBeGreaterThan(0);
  });
});

describe('lava forms and 10-day lava lake cooling', () => {
  it('cools a lava lake through ten days from 1443 K to dark crust in visible while remaining warm in mid-IR', () => {
    const lakeParams = {
      address: 'world:lava:lake',
      seed: 23,
      areaM2: 12000,
      startMoment: 0n,
      endMoment: steps(2 * 86400),
      ambientK: 290,
      overturnPeriodS: 7200,
    };

    const days = [0, 1, 2, 3, 5, 10];
    const visW: number[] = [];
    const mirW: number[] = [];
    const crustK: number[] = [];

    for (const day of days) {
      const m = steps(day * 86400 + 30);
      const snap = lavaCoolingStateAt(lakeParams, m);
      const lake = lavaLakeEmitter(lakeParams, m);
      assert.isTrue(lake.ok);
      const v = emitterGives(lake.value, m, VIS);
      const ir = emitterGives(lake.value, m, MIR);
      assert.isTrue(v.ok);
      assert.isTrue(ir.ok);
      visW.push(v.value.totalWatts);
      mirW.push(ir.value.totalWatts);
      crustK.push(snap.crustTemperatureK);
    }

    expect(crustK[0]!).toBeGreaterThan(950);
    expect(crustK[5]!).toBeLessThan(650);
    expect(visW[0]!).toBeGreaterThan(visW[5]! * 10);
    expect(mirW[5]!).toBeGreaterThan(1e6);

    const day3 = steps(3 * 86400);
    const lakeDay3 = lavaLakeEmitter(lakeParams, day3);
    assert.isTrue(lakeDay3.ok);
    const crustSpot = surfaceSpotRadianceAt(lakeDay3.value, 0.2, nuOfUm(1.5), day3);
    const crackSpot = surfaceSpotRadianceAt(lakeDay3.value, 0.99, nuOfUm(1.5), day3);
    expect(crackSpot.temperatureK).toBeGreaterThan(crustSpot.temperatureK);
    expect(crackSpot.radianceWPerM2SrHz).toBeGreaterThan(crustSpot.radianceWPerM2SrHz);
  });

  it('models flows, fissures, fountains, skylight tubes, underwater pillows, magma worlds, ash plumes and dated eruptions', () => {
    const base = { address: 'world:lava:site', seed: 31, areaM2: 500, startMoment: 0n, ambientK: 290 };
    const m = steps(600);
    const forms = [
      lavaFlowEmitter(base, m),
      lavaFissureEmitter(base, m),
      lavaFountainEmitter(base, m),
      lavaTubeSkylightEmitter(base, m),
      pillowLavaEmitter(base, m),
      magmaWorldPatchEmitter(base, m),
      ashPlumeLitFromBelowEmitter(base, m),
    ];

    for (const res of forms) {
      assert.isTrue(res.ok);
      const nir = emitterGives(res.value, m, NIR);
      const mir = emitterGives(res.value, m, MIR);
      const t = emitterTakes(res.value, VIS);
      assert.isTrue(nir.ok);
      assert.isTrue(mir.ok);
      assert.isTrue(t.ok);
      expect(nir.value.totalWatts + mir.value.totalWatts, res.value.label).toBeGreaterThan(0);
    }

    const skylight = lavaTubeSkylightEmitter({ ...base, skylightRadiusM: 2, roofThicknessM: 5 }, m);
    assert.isTrue(skylight.ok);
    expect(skylight.value.shape.form).toBe('aperture');

    const dry = lavaFlowEmitter(base, m);
    const wet = pillowLavaEmitter({ ...base, waterDepthM: 15 }, m);
    assert.isTrue(dry.ok);
    assert.isTrue(wet.ok);
    const dryMir = emitterGives(dry.value, m, MIR);
    const wetMir = emitterGives(wet.value, m, MIR);
    const wetVis = emitterGives(wet.value, m, VIS);
    assert.isTrue(dryMir.ok);
    assert.isTrue(wetMir.ok);
    assert.isTrue(wetVis.ok);
    expect(wetMir.value.parts.every(part => !part.name.includes('lava cracks'))).toBe(true);
    expect(wetMir.value.totalWatts).toBeLessThan(dryMir.value.totalWatts * 0.02);
    expect(wetVis.value.parts.some(part => part.name.includes('lava cracks'))).toBe(true);

    const erupted = lavaEmittersFromEruption(
      { id: 'erupt-1', address: 'world:volcano:0', seed: 9, start: 0n, end: steps(86400), vei: 3, ambientK: 285 },
      steps(3600),
    );
    assert.isTrue(erupted.ok);
    expect(erupted.value.length).toBe(2);
  });
});
