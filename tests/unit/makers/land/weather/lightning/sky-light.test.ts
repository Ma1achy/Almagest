import { assert, describe, expect, it } from 'vitest';
import { TWELVE_BANDS, bandAroundUm } from '../../../../../../src/core/physics/light/spectrum/bands';
import { steps } from '../../../../../../src/universe/time/clock';
import { emitterGives, emitterTakes } from '../../../../../../src/makers/shared/light/adapters/emit';
import type { AuroralOval } from '../../../../../../src/makers/cosmos/magnetism/records';
import {
  airglowEmitter,
  lightningStrokeEmitter,
  localAuroraEmitter,
  meteorOrFallEmitter,
  noctilucentCloudEmitter,
  volcanicLightningEmitters,
} from '../../../../../../src/makers/land/weather/lightning';

const VIS = TWELVE_BANDS[5]!;
const NIR = TWELVE_BANDS[6]!;
const FUV = TWELVE_BANDS[3]!;

describe('weather and sky light emitters', () => {
  it('models cloud-to-ground, intracloud and giant-planet storm lightning through the stroke train', () => {
    const flash = {
      moment: 0n,
      offsetEastM: 500,
      offsetNorthM: -200,
      originAltitudeM: 4200,
      cloudToGround: true,
      strokeCount: 4,
      relativePower: 1.2,
      key: 4242,
    };
    const cg = lightningStrokeEmitter({ address: 'sky:cg', flash, stormBaseM: 1200, stormTopM: 12000 });
    const ic = lightningStrokeEmitter({ address: 'sky:ic', flash: { ...flash, cloudToGround: false }, stormBaseM: 1200, stormTopM: 12000 });
    const giant = lightningStrokeEmitter({ address: 'sky:giant', flash, stormBaseM: 50000, stormTopM: 120000, giantAtmosphere: true });

    const cgPeak = emitterGives(cg, steps(0.0002), VIS);
    const cgLater = emitterGives(cg, steps(2.0), VIS);
    const icPeak = emitterGives(ic, steps(0.0002), VIS);
    const giantPeak = emitterGives(giant, steps(0.0002), VIS);
    assert.isTrue(cgPeak.ok);
    assert.isTrue(cgLater.ok);
    assert.isTrue(icPeak.ok);
    assert.isTrue(giantPeak.ok);

    expect(cgPeak.value.totalWatts).toBeGreaterThan(1e8);
    expect(cgLater.value.totalWatts).toBe(0);
    expect(giantPeak.value.totalWatts).toBeGreaterThan(cgPeak.value.totalWatts * 5);
    expect(ic.volumes?.length).toBe(1);
    expect(icPeak.value.totalWatts).toBeGreaterThan(1e7);
  });

  it('models volcanic lightning, local aurora, airglow, meteors/falls and noctilucent clouds', () => {
    let foundVolcanic = false;
    for (let s = 0; s < 40; s++) {
      const bolts = volcanicLightningEmitters({
        address: 'sky:volcano',
        seed: 101 + s,
        moment: steps(s * 2 + 0.1),
        vei: 4,
        plumeHeightM: 8000,
        ashOpticalDepthV: 3.5,
      });
      if (bolts.length) {
        const g = emitterGives(bolts[0]!, steps(s * 2 + 0.4), VIS);
        assert.isTrue(g.ok);
        if (g.value.totalWatts > 0) {
          foundVolcanic = true;
          break;
        }
      }
    }
    expect(foundVolcanic).toBe(true);

    const oval: AuroralOval = {
      present: true,
      kind: 'global-oval',
      airSpecies: 'air',
      magneticAxis: [0, 0, 1],
      polewardColatitudeDeg: 14,
      centerColatitudeDeg: 20,
      equatorwardColatitudeDeg: 26,
      widthDeg: 12,
      antisunwardShiftDeg: 4,
      totalPowerW: 4e10,
      energyFluxMwM2: 12,
      electronEnergyKeV: 6,
      altitudeRangeKm: [90, 350],
      peakAltitudeKm: 115,
      substormPeriodS: 600,
      crustalPatches: [],
      moonFootprints: [],
    };
    const theta = (20 * Math.PI) / 180;
    const aurora = localAuroraEmitter({
      address: 'sky:polar',
      seed: 7,
      oval,
      direction: [Math.sin(theta), 0, Math.cos(theta)],
      areaM2: 1e8,
    });
    assert.isNotNull(aurora);
    const greenLine = bandAroundUm(0.5577, 0.02, 'oi-5577');
    assert.isTrue(greenLine.ok);
    const aurGreen = emitterGives(aurora, steps(10), greenLine.value);
    const aurFuv = emitterGives(aurora, steps(10), FUV);
    assert.isTrue(aurGreen.ok);
    assert.isTrue(aurFuv.ok);
    expect(aurGreen.value.totalWatts).toBeGreaterThan(5e3);
    expect(aurFuv.value.totalWatts).toBeGreaterThan(4e3);
    expect(localAuroraEmitter({ address: 'sky:equator', seed: 7, oval, direction: [1, 0, 0], areaM2: 1e8 })).toBeNull();

    const glow = airglowEmitter({ address: 'sky:night', seed: 3, areaM2: 1e6, surfacePressurePa: 101325, o2Share: 0.21 });
    assert.isNotNull(glow);
    const glowVis = emitterGives(glow, 0n, VIS);
    const glowNir = emitterGives(glow, 0n, NIR);
    assert.isTrue(glowVis.ok);
    assert.isTrue(glowNir.ok);
    expect(glowNir.value.totalWatts).toBeGreaterThan(glowVis.value.totalWatts * 100);

    const meteor = meteorOrFallEmitter({ address: 'sky:bolide', seed: 5, startMoment: 0n, kineticEnergyJ: 4e12, surfacePressurePa: 101325 });
    assert.isNotNull(meteor);
    const peakMoment = meteor.course?.form === 'dated-window' ? meteor.course.dated.peak : steps(1);
    const bolideVis = emitterGives(meteor, peakMoment, VIS);
    const bolideAfter = emitterGives(meteor, steps(60), VIS);
    assert.isTrue(bolideVis.ok);
    assert.isTrue(bolideAfter.ok);
    expect(bolideVis.value.totalWatts).toBeGreaterThan(1e9);
    expect(bolideAfter.value.totalWatts).toBe(0);

    const nlc = noctilucentCloudEmitter({
      address: 'sky:nlc',
      seed: 11,
      areaM2: 1e8,
      noctilucentStrength: 0.8,
      solarElevationDeg: -10,
      starFluxWm2: 1361,
      starTemperatureK: 5772,
    });
    assert.isNotNull(nlc);
    const nlcVis = emitterGives(nlc, 0n, VIS);
    const nlcTakes = emitterTakes(nlc, VIS);
    assert.isTrue(nlcVis.ok);
    assert.isTrue(nlcTakes.ok);
    expect(nlcVis.value.totalWatts).toBeGreaterThan(1e6);
    expect(noctilucentCloudEmitter({
      address: 'sky:nlc-day',
      seed: 11,
      areaM2: 1e8,
      noctilucentStrength: 0.8,
      solarElevationDeg: 10,
      starFluxWm2: 1361,
      starTemperatureK: 5772,
    })).toBeNull();
  });
});
