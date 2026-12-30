import { bellMountain } from './mountain';
import { terrainWake } from '../../../../../src/makers/land/weather/sky/wake';
import { saturationMixingRatio } from '../../../../../src/makers/land/weather/math';
import { coldTrap, waveAir } from '../../../../../src/makers/land/weather/sky/stratosphere';
import { expect, it } from 'vitest';
import { iceSaturationVapourPressurePa, WATER_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { growCrest, projectedSizes, type Crest } from '../../../../../src/makers/land/weather/sky/crest';
import { waveLayer } from '../../../../../src/makers/land/weather/sky/wave-ice';
import { diagnoseSky } from '../../../../../src/makers/land/weather/sky/clouds';
import type { ColumnProfileInput } from '../../../../../src/makers/land/weather/sky/cloud-kinds';
import type { WeatherSample } from '../../../../../src/makers/land/weather/sky/column';
import { cloudRecordsFromWeather } from '../../../../../src/kinds/land/weather/columns/puffs';
import { condensate } from '../../../../../src/kinds/land/weather/columns/condensate';
import { EARTH, MARS } from './worlds';

const ice = (temperatureK: number) => iceSaturationVapourPressurePa(WATER_VAPOUR, temperatureK);
const crest: Crest = {
  altitudeM: 20000, wavelengthM: 25000, liftM: 1150, eastMS: 28, northMS: 0, shearMS: 6,
  pressurePa: 5500, temperatureK: 193,
  gas: { densityKgM3: 917, refractiveIndex: 1.31, gasConstantJKgK: 461.5, moleFraction: 5e-6, nucleiPerM3: 5e6 },
};

it('requires frost crossing, air flow and vapour, and conserves the available mass across the crest', () => {
  const grow = (change: Partial<Crest>) => growCrest(EARTH, { ...crest, ...change }, ice);
  expect(grow({ temperatureK: 210 })).toBeUndefined();
  expect(grow({ eastMS: 0 })).toBeUndefined();
  expect(grow({ liftM: 0 })).toBeUndefined();
  expect(grow({ gas: { ...crest.gas, moleFraction: 0 } })).toBeUndefined();
  const field = grow({})!;
  const { samples } = field;
  const centre = samples[16]!;
  const projected = projectedSizes(5, 0.1);
  expect(projected.radiusUm).toBeCloseTo(5.1);
  expect(projected.variance).toBeCloseTo(1 / 102, 8);
  expect(centre.radiusUm).toBeGreaterThan(1);
  expect(centre.radiusUm).toBeLessThan(10);
  expect(samples[4]!.radiusUm).toBeLessThan(centre.radiusUm);
  expect(samples[4]!.spread).toBeLessThan(centre.spread);
  expect(grow({ eastMS: 56 })!.samples[16]!.radiusUm).toBeLessThan(centre.radiusUm);
  expect(samples.at(-1)!.massKgM3).toBe(0);
  for (const grain of samples) expect(grain.massKgM3).toBeLessThan(crest.pressurePa * crest.gas.moleFraction / (461.5 * 180));
  const sheet = waveLayer(field, 'Nacreous', true, 1);
  const air = { sky: { dust: {}, fog: {}, storm: {}, heaps: {}, sheets: [sheet] }, wind: {}, lift: {}, moment: 0n, vapour: WATER_VAPOUR } as unknown as WeatherSample;
  const read = condensate(air, { seed: 7, surfaceM: [EARTH.radiusM, 0, 0], cellM: 1 }, sheet.baseM, sheet.topM);
  expect(read.radiusUm).toBeCloseTo(centre.radiusUm);
  expect(read.refractiveIndex).toBeCloseTo(crest.gas.refractiveIndex);
  expect(read.iceShare).toBe(1);
  const volume = cloudRecordsFromWeather(air, 7, [1, 0, 0], EARTH.radiusM, 30000, 1);
  expect(volume.grainSheets[0]?.grains).toBe(field);
  expect(volume.sheets).toHaveLength(0);
  expect(volume.sizeM[2]).toBeGreaterThanOrEqual(sheet.topM);
});

it('uses the pressure and vapour in this air, including a carbon dioxide frost point', () => {
  const climate = {
    seaLevelTemperatureK: 250, dayWaveK: 0, elevationM: 0, seaShare: 0, precipitationMYr: 0, relativeHumidity: 0.3,
    meanWindEastMS: 10, meanWindNorthMS: 0, inlandShare: 1, upwindSlope: 0, ridgeHeightM: 600, ridgeHalfWidthM: 12000,
    leeDistanceM: 0, meanHeapsCover: 0, meanDecksCover: 0, meanHighCover: 0,
  };
  const column = (temperatureK: number, pressurePa: number, moisture: number): ColumnProfileInput => ({
    heightsM: Float64Array.of(0, 10000, 12000), tropopauseM: 10000, highBaseM: 10000,
    temperatureK: Float64Array.of(250, temperatureK, temperatureK), surfaceTemperatureK: 250,
    pressurePa: Float64Array.of(pressurePa * 4, pressurePa, pressurePa), mixingRatio: new Float64Array(3).fill(moisture),
    windEastMS: Float64Array.of(10, 26, 32), windNorthMS: new Float64Array(3), ridgeWaveAmpM: 500, ridgeWavelengthM: 24000,
    verticalWindMS: new Float64Array(3), relativeHumidity: new Float64Array(3).fill(0.3),
    lift: { lclM: 6000, lfcM: 0, equilibriumM: 0, capeJKg: 0, cinJKg: 0, baseTemperatureK: 250, freezingLevelM: 0, glaciationLevelM: 3000 },
    groundTemperatureK: 250, dewPointK: 225, sensibleHeatFluxWM2: 0, previousHeatFluxWM2: 0, mixedDepthM: 500,
    inversionLidM: 500, inversionJumpK: 0, surfaceWindMS: 10, nightChillK: 0, coldPoolDepthM: 0, seaAirDiffK: 0,
    frontalLift: 0, frontalBaseM: 0, frontalTopM: 0, coldFrontProximity: 0, anticycloneCalm: 0, midMoisture: 0,
    midBaseM: 3000, midDepthM: 500, highMoisture: 0, highDepthM: 900, dustStormBoost: 0, tropicalWetness: 0,
    solarElevationDeg: -1, seasonSummer: -1, absLatDeg: 70,
  });
  const damp = column(193, 30000, 1e-5);
  expect(coldTrap(EARTH, damp)).toBeCloseTo(ice(193) / 30000, 10);
  expect(coldTrap(EARTH, column(193, 30000, 0))).toBe(0);
  const winter = { ...damp, hemisphereSinDeclination: -0.39 };
  const summer = { ...damp, hemisphereSinDeclination: 0.39 };
  const coldAir = waveAir(EARTH, winter, 20000);
  expect(coldAir.temperatureK).toBeLessThan(waveAir(EARTH, summer, 20000).temperatureK);
  expect((coldAir.eastMS - waveAir(EARTH, winter, 15000).eastMS) * EARTH.sky.spinWay).toBeGreaterThan(0);
  expect(waveAir(EARTH, { ...winter, absLatDeg: 0 }, 20000)).toEqual(waveAir(EARTH, summer, 20000));
  const sky = diagnoseSky(EARTH, column(193, 30000, 1e-5), climate, 0);
  expect(sky.sheets.length).toBeGreaterThan(1);
  expect(sky.sheets[0]?.grains).toBeDefined();
  expect(sky.sheets[0]?.flow).toBeDefined();
  expect(sky.dominantCloudKind).toBe('Nacreous');
  expect(sky.cloudCoverTotal).toBeCloseTo(sky.upper.nacreousStrength);
  expect(diagnoseSky(EARTH, column(193, 30000, 0), climate, 0).sheets).toHaveLength(0);
  const low = column(280, 25000, 0);
  low.temperatureK.fill(280);
  low.pressurePa.fill(85000);
  low.mixingRatio.fill(0.93 * saturationMixingRatio(EARTH, 280, 85000));
  low.windEastMS.fill(28);
  const layers = diagnoseSky(EARTH, low, climate, 0).sheets.filter(s => s.grains);
  expect(layers.map(s => s.kindName)).toEqual(['Stratocumulus lenticularis', 'Altocumulus lenticularis']);
  const terrain = bellMountain(900);
  expect(terrainWake(layers[1]!.grains!, terrain, layers[1]!.cellWidthM / 6)).toBeUndefined();
  for (const layer of layers) {
    const wake = terrainWake(layer.grains!, bellMountain(1200), layer.cellWidthM / 6)!;
    expect(wake.cover).toBeGreaterThan(0);
    expect(wake.cover).toBeLessThan(0.5);
    expect(wake.samples.slice(0, wake.width).every(s => !s.massKgM3)).toBe(true);
    expect(wake.samples.slice(-wake.width).every(s => !s.massKgM3)).toBe(true);
    const depths = wake.samples.map(sample => sample.topM - sample.baseM);
    const thickest = depths.indexOf(Math.max(...depths));
    const row = Math.floor(thickest / wake.width) * wake.width;
    const column = thickest % wake.width;
    expect(depths[row]).toBe(0);
    expect(depths[row + wake.width - 1]).toBe(0);
    const section = depths.filter((_, i) => i % wake.width === column);
    expect(section.some(depth => depth > 0 && depth < depths[thickest]!)).toBe(true);
  }
  const cold = column(132, 200, 0);
  expect(diagnoseSky(MARS, cold, climate, 0).sheets).toHaveLength(0);
  expect(diagnoseSky({ ...MARS, co2Share: 0.95 }, cold, climate, 0).sheets[0]?.grains?.crest.gas.densityKgM3).toBe(1560);
});
