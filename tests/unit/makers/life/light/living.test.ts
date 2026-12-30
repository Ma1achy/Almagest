import { assert, describe, expect, it } from 'vitest';
import { TWELVE_BANDS, bandAroundUm } from '../../../../../src/core/physics/light/spectrum/bands';
import { steps } from '../../../../../src/universe/time/clock';
import { emitterGives, emitterTakes } from '../../../../../src/makers/shared/light/adapters/emit';
import {
  deepSeaJellyEmitter,
  deepSeaLureEmitter,
  fireflySwarmEmitter,
  fungiGlowEmitter,
  glowWormEmitter,
  imaginedLifeEmitter,
  seaSparkleEmitter,
  starLifeLightEmitters,
  type StarLifeGlowFace,
} from '../../../../../src/makers/life/light';

const VIS = TWELVE_BANDS[5]!;
const MIR = TWELVE_BANDS[7]!;
const FIR = TWELVE_BANDS[8]!;

describe('living light emitters', () => {
  it('models fungi, wave/swimmer-woken sea sparkle, deep-sea lures, jellies, glow-worms and firefly rhythms', () => {
    const fungi = fungiGlowEmitter({ address: 'life:fungi', seed: 1, clusterCount: 20, areaM2: 0.4, temperatureK: 288 });
    const fungiVis = emitterGives(fungi, 0n, VIS);
    assert.isTrue(fungiVis.ok);
    expect(fungiVis.value.totalWatts).toBeGreaterThan(1e-6);

    const calmSparkle = seaSparkleEmitter({ address: 'life:calm', seed: 2, areaM2: 100, mixedDepthM: 5, temperatureK: 290, windMS: 0.5, solarElevationDeg: -15 });
    const waveSparkle = seaSparkleEmitter({ address: 'life:waves', seed: 2, areaM2: 100, mixedDepthM: 5, temperatureK: 290, windMS: 9, solarElevationDeg: -15 });
    const swimmerSparkle = seaSparkleEmitter({ address: 'life:swim', seed: 2, areaM2: 100, mixedDepthM: 5, temperatureK: 290, windMS: 0.5, swimmerDisturbance01: 0.9, solarElevationDeg: -15 });
    const daySparkle = seaSparkleEmitter({ address: 'life:day', seed: 2, areaM2: 100, mixedDepthM: 5, temperatureK: 290, windMS: 9, swimmerDisturbance01: 1, solarElevationDeg: 35 });

    const gCalm = emitterGives(calmSparkle, steps(1), VIS);
    const gWave = emitterGives(waveSparkle, steps(1), VIS);
    const gSwim = emitterGives(swimmerSparkle, steps(1), VIS);
    const gDay = emitterGives(daySparkle, steps(1), VIS);
    assert.isTrue(gCalm.ok);
    assert.isTrue(gWave.ok);
    assert.isTrue(gSwim.ok);
    assert.isTrue(gDay.ok);
    expect(gCalm.value.totalWatts).toBeLessThan(1e-18);
    expect(gDay.value.totalWatts).toBeLessThan(1e-18);
    expect(gCalm.value.parts.every(part => !part.name.includes('luciferin'))).toBe(true);
    expect(gWave.value.totalWatts).toBeGreaterThan(0.01);
    expect(gSwim.value.totalWatts).toBeGreaterThan(0.01);

    const lure = deepSeaLureEmitter({ address: 'life:lure', seed: 3, count: 10, depthM: 900, temperatureK: 277 });
    const shallowLure = deepSeaLureEmitter({ address: 'life:shallow', seed: 3, count: 10, depthM: 20, temperatureK: 290 });
    const jelly = deepSeaJellyEmitter({ address: 'life:jelly', seed: 4, count: 8, depthM: 600, temperatureK: 277 });
    const gLure = emitterGives(lure, steps(1), VIS);
    const gShallow = emitterGives(shallowLure, steps(1), VIS);
    const gJelly = emitterGives(jelly, steps(1), VIS);
    const tJelly = emitterTakes(jelly, VIS);
    assert.isTrue(gLure.ok);
    assert.isTrue(gShallow.ok);
    assert.isTrue(gJelly.ok);
    assert.isTrue(tJelly.ok);
    expect(gLure.value.totalWatts).toBeGreaterThan(1e-6);
    expect(gShallow.value.totalWatts).toBeLessThan(1e-18);
    expect(gJelly.value.totalWatts).toBeGreaterThan(1e-6);
    expect(tJelly.value.letThrough + tJelly.value.spread).toBeGreaterThan(0.5);

    const worms = glowWormEmitter({ address: 'life:cave-worms', seed: 5, count: 100, areaM2: 4, temperatureK: 286, solarElevationDeg: 40, inCave: true });
    const gWorms = emitterGives(worms, 0n, VIS);
    assert.isTrue(gWorms.ok);
    expect(gWorms.value.totalWatts).toBeGreaterThan(1e-5);

    const flies = fireflySwarmEmitter({ address: 'life:flies', seed: 6, count: 80, areaM2: 200, temperatureK: 295, solarElevationDeg: -10 });
    let maxFlash = 0;
    let minFlash = Infinity;
    for (let t = 0; t < 120; t++) {
      const r = emitterGives(flies, steps(t * 0.1), VIS, { ambientTemperatureK: 295 });
      assert.isTrue(r.ok);
      if (r.value.totalWatts > maxFlash) maxFlash = r.value.totalWatts;
      if (r.value.totalWatts < minFlash) minFlash = r.value.totalWatts;
    }
    expect(maxFlash).toBeGreaterThan(1e-3);
    expect(minFlash).toBe(0);
  });

  it('keeps imagined life and star life off by default and emits the exact 25.984 um Petrova line when enabled', () => {
    expect(imaginedLifeEmitter({
      address: 'life:imagined-off',
      seed: 9,
      imaginedEnabled: false,
      label: 'Luminous fern',
      areaM2: 2,
      metabolicPowerW: 40,
      temperatureK: 292,
    })).toBeNull();

    const imaginedOn = imaginedLifeEmitter({
      address: 'life:imagined-on',
      seed: 9,
      imaginedEnabled: true,
      label: 'Luminous fern',
      areaM2: 2,
      metabolicPowerW: 40,
      temperatureK: 292,
    });
    assert.isNotNull(imaginedOn);
    const imgVis = emitterGives(imaginedOn, steps(1), VIS);
    assert.isTrue(imgVis.ok);
    expect(imgVis.value.totalWatts).toBeGreaterThan(0);

    const mockFace: StarLifeGlowFace = {
      coverMean: 0.08,
      suitability: { imaginedEnabled: true },
      arc: {
        petrovaPowerOutW: 2.5e22,
        petrovaPowerBackW: 1.5e22,
        petrovaWavelengthM: 25.984e-6,
        shellTemperatureK: 369.565,
      },
    };

    expect(starLifeLightEmitters({ address: 'star:A', seed: 1, starRadiusM: 6.957e8, face: mockFace, imaginedEnabled: false })).toEqual([]);

    const starLifeOn = starLifeLightEmitters({ address: 'star:A', seed: 1, starRadiusM: 6.957e8, face: mockFace, imaginedEnabled: true });
    expect(starLifeOn).toHaveLength(2);
    const petrovaBand = bandAroundUm(25.984, 0.05, 'petrova');
    const offBand = bandAroundUm(20.0, 0.05, 'off-petrova');
    assert.isTrue(petrovaBand.ok);
    assert.isTrue(offBand.ok);

    const onLine = emitterGives(starLifeOn[1]!, 0n, petrovaBand.value);
    const offLine = emitterGives(starLifeOn[1]!, 0n, offBand.value);
    const shellMir = emitterGives(starLifeOn[0]!, 0n, MIR);
    const shellFir = emitterGives(starLifeOn[0]!, 0n, FIR);
    assert.isTrue(onLine.ok);
    assert.isTrue(offLine.ok);
    assert.isTrue(shellMir.ok);
    assert.isTrue(shellFir.ok);
    expect(onLine.value.totalWatts).toBeCloseTo(4.0e22, -19);
    expect(offLine.value.totalWatts).toBe(0);
    expect(shellMir.value.totalWatts).toBeGreaterThan(3e20);
    expect(shellFir.value.totalWatts).toBeGreaterThan(3e19);
  });
});
