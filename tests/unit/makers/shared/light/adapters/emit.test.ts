import { describe, expect, it } from 'vitest';
import {
  TWELVE_BANDS,
  gives,
  takes,
} from '../../../../../../src/makers/shared/light/index';
import {
  JUPITER_KG,
  brownDwarfEmitter,
  candleEmitter,
  decayInIceEmitter,
  directedBeamEmitter,
  emitterGives,
  emitterTakes,
  engineNozzleEmitter,
  fireEmitter,
  fluorescentMineralEmitter,
  forgeOrKilnEmitter,
  groundEmitter,
  hotGiantNightsideEmitter,
  hydrothermalVentEmitter,
  litWindowOrStreetEmitter,
  livingBodyEmitter,
  neonTubeEmitter,
  oilLanternEmitter,
  radiatorEmitter,
  reactorCerenkovEmitter,
  reentryPlasmaEmitter,
  screenEmitter,
  seaEmitter,
  shipEmitter,
  shockedStoneEmitter,
  sulphurFlameEmitter,
  surfaceSpotRadianceAt,
  swarmEmitter,
  townEmitter,
  volumeCoefficientsAtNu,
  warmWasteEmitter,
  weldingEmitter,
  worldEmitter,
  type EmitterRecord,
} from '../../../../../../src/makers/shared/light/adapters/emit';
import { AU, EARTH_KG, EARTH_M, SUN_K, SUN_M } from '../../../../../../src/universe/systems/record';
import { nuOfUm } from '../../../../../../src/core/physics/light/spectrum/domain';
import { steps } from '../../../../../../src/universe/time/clock';

const BASELINE_CASES = {
  fireWild: fireEmitter({
    address: 'case:fire:wild', fireKind: 'wildfire',
    areaM2: 100, flameTemperatureK: 1380, emberTemperatureK: 1020, sootOpticalDepthV: 1.4, smokeColumnTauV: 2.5,
  }),
  fireLava: fireEmitter({
    address: 'case:fire:lava', fireKind: 'lava-fissure',
    areaM2: 100, flameTemperatureK: 1380, emberTemperatureK: 1350, sootOpticalDepthV: 0.2, smokeColumnTauV: 0.5,
  }),
  seaWater: seaEmitter({
    address: 'case:sea:water', areaM2: 1, depthM: 200, temperatureK: 289,
    liquid: 'water', incidentIrradianceWm2: 500, incidentStarK: SUN_K,
  }),
  seaMethane: seaEmitter({
    address: 'case:sea:methane', areaM2: 1, depthM: 200, temperatureK: 94,
    liquid: 'methane', incidentIrradianceWm2: 15, incidentStarK: SUN_K,
  }),
  seaLava: seaEmitter({
    address: 'case:sea:lava', areaM2: 1, depthM: 50, temperatureK: 1450,
    liquid: 'lava',
  }),
  groundBasalt: groundEmitter({
    address: 'case:ground:basalt', areaM2: 1, material: 'basalt',
    temperatureK: 290, incidentIrradianceWm2: 400, incidentStarK: SUN_K,
  }),
  livingCanopy: livingBodyEmitter({
    address: 'case:living:canopy', organism: 'plant-canopy',
    areaM2: 4, temperatureK: 291, incidentIrradianceWm2: 450, incidentStarK: SUN_K,
  }),
  livingAnimal: livingBodyEmitter({
    address: 'case:living:animal', organism: 'warm-animal',
    areaM2: 1.8, massKg: 75, temperatureK: 304, incidentIrradianceWm2: 0,
  }),
  livingBiolum: livingBodyEmitter({
    address: 'case:living:biolum', organism: 'bioluminescent',
    areaM2: 0.02, temperatureK: 285, bioluminescenceW: 1e-4, bioluminescenceUm: 0.48,
  }),
  townCivic: townEmitter({
    address: 'case:town:50000', areaM2: 3.6e7, population: 50000,
    powerPerPersonW: 3200, ambientTemperatureK: 287, nightLightingShare: 0.018,
    radioLeakageShare: 2.5e-4, beaconWatts: 1e5, incidentIrradianceWm2: 220, incidentStarK: SUN_K,
  }),
  shipPion: shipEmitter({
    address: 'case:ship:pion', hullAreaM2: 450, hullMaterial: 'aluminium',
    hullTemperatureK: 285, reactorPowerW: 2.5e6, radiatorTemperatureK: 620,
    driveKind: 'pion', thrustPowerW: 5e8, searchlightLumens: 12000, radarWatts: 1500,
  }),
  shipFusion: shipEmitter({
    address: 'case:ship:fusion', hullAreaM2: 450, hullMaterial: 'gold',
    hullTemperatureK: 290, reactorPowerW: 1e6, radiatorTemperatureK: 550,
    driveKind: 'fusion', thrustPowerW: 2e8,
  }),
  swarmPartial: swarmEmitter({
    address: 'case:swarm:35', coverageFraction: 0.35, orbitRadiusM: AU,
    starTemperatureK: SUN_K, starRadiusM: SUN_M, beaconWatts: 1e6,
  }),
  worldEarth: worldEmitter({
    address: 'case:world:earth', seed: 42, worldMake: 'sea',
    massKg: EARTH_KG, radiusM: EARTH_M, warmthK: 288, pressurePa: 101325, rotationDayS: 86400,
    ageGyr: 4.5, starTemperatureK: SUN_K, starRadiusM: SUN_M, starDistanceM: AU,
    gases: { o2: 0.21, co2: 0.0004 }, nightCityPowerW: 1e10,
  }),
  worldGiant: worldEmitter({
    address: 'case:world:giant', seed: 43, worldMake: 'giant',
    massKg: JUPITER_KG, radiusM: 6.9911e7, warmthK: 124, pressurePa: 1e5, rotationDayS: 35730,
    ageGyr: 4.5, starTemperatureK: SUN_K, starRadiusM: SUN_M, starDistanceM: 5.2 * AU,
    gases: { h2: 0.86, he: 0.138, ch4: 0.002 },
  }),
} as const;

describe('unified emitter law', () => {
  it('evaluates all refactored adapter families across all 12 bands with exact attribution and takes partition', () => {
    for (const [name, rec] of Object.entries(BASELINE_CASES)) {
      let totalAll = 0;
      for (const band of TWELVE_BANDS) {
        const g = gives(rec, 0n, band);
        expect(g.ok, `${name} gives ${band.id}`).toBe(true);
        if (g.ok) {
          totalAll += g.value.totalWatts;
          const partSum = g.value.parts.reduce((s, p) => s + p.watts, 0);
          expect(Math.abs(partSum - g.value.totalWatts)).toBeLessThanOrEqual(1e-9 * Math.max(1, g.value.totalWatts));
        }
        const t = takes(rec, 0n, band);
        expect(t.ok, `${name} takes ${band.id}`).toBe(true);
        if (t.ok) {
          expect(t.value.reflected + t.value.letThrough + t.value.swallowed + t.value.spread).toBeCloseTo(1, 9);
        }
      }
      expect(totalAll, name).toBeGreaterThan(0);
    }
    const earthX = gives(BASELINE_CASES.worldEarth, 0n, TWELVE_BANDS[2]!);
    expect(earthX.ok).toBe(true);
    if (earthX.ok) {
      const exactCorrection = 1 / (1 - Math.exp(-(3000 - 150) / 450));
      expect(earthX.value.totalWatts / 76036737.98071097).toBeCloseTo(exactCorrection, 4);
    }
  });

  it('derives lamp watts from the exact same surface radiance and volume emission laws', () => {
    const record: EmitterRecord = {
      id: 'test:patterned',
      address: 'test:patterned',
      family: 'ground',
      areaM2: 10,
      shape: { form: 'surface', normal: [0, 0, 1] },
      surfaces: [
        { name: 'Cool crust', areaShare: 0.9, temperatureK: 600, optics: { form: 'constant', reflectance: 0.05, source: 'test' }, source: 'test' },
        { name: 'Molten crack', areaShare: 0.1, temperatureK: 1400, optics: { form: 'constant', reflectance: 0.05, source: 'test' }, source: 'test' },
      ],
      source: 'test',
    };
    const nu = nuOfUm(2.0);
    const crustSpot = surfaceSpotRadianceAt(record, 0.5, nu, 0n);
    const crackSpot = surfaceSpotRadianceAt(record, 0.95, nu, 0n);
    expect(crustSpot.layerName).toBe('Cool crust');
    expect(crackSpot.layerName).toBe('Molten crack');
    expect(crackSpot.radianceWPerM2SrHz).toBeGreaterThan(crustSpot.radianceWPerM2SrHz * 100);

    const meanRadiance = 0.9 * crustSpot.radianceWPerM2SrHz + 0.1 * crackSpot.radianceWPerM2SrHz;
    const narrow = { id: 'narrow', label: 'narrow', nuLoHz: nu * 0.999, nuHiHz: nu * 1.001, umLo: 1.998, umHi: 2.002, evLo: 0.619, evHi: 0.621 };
    const lamp = emitterGives(record, 0n, narrow);
    expect(lamp.ok).toBe(true);
    if (!lamp.ok) return;
    const expectedW = record.areaM2 * Math.PI * meanRadiance * (narrow.nuHiHz - narrow.nuLoHz);
    expect(Math.abs(lamp.value.totalWatts / expectedW - 1)).toBeLessThan(0.005);
  });

  it('gives volume absorption, scattering and emission per metre alongside integrated lamp watts', () => {
    const reactor = reactorCerenkovEmitter({ address: 'test:reactor', powerW: 1e6, areaM2: 4, thicknessM: 2 });
    const vol = reactor.volumes![0]!;
    const blue = volumeCoefficientsAtNu(vol, nuOfUm(0.42), { powerScale: 1, temperatureScale: 1, active: true }, 1e6, 4);
    const red = volumeCoefficientsAtNu(vol, nuOfUm(0.68), { powerScale: 1, temperatureScale: 1, active: true }, 1e6, 4);
    expect(blue.emissionWPerM3SrHz).toBeGreaterThan(red.emissionWPerM3SrHz);
    expect(blue.kappaAbsPerM).toBeLessThan(red.kappaAbsPerM);
    const vis = emitterGives(reactor, 0n, TWELVE_BANDS[5]!);
    expect(vis.ok && vis.value.totalWatts).toBeGreaterThan(10);
  });

  it('evaluates all matter, made and space catalog records plus a brand-new invented record with zero code changes', () => {
    const catalogRecords: readonly EmitterRecord[] = [
      hydrothermalVentEmitter({ address: 'cat:vent' }),
      sulphurFlameEmitter({ address: 'cat:sulphur' }),
      shockedStoneEmitter({ address: 'cat:shocked' }),
      fluorescentMineralEmitter({ address: 'cat:uv-mineral', uvIrradianceWm2: 20 }),
      decayInIceEmitter({ address: 'cat:ice-decay' }),
      reactorCerenkovEmitter({ address: 'cat:reactor' }),
      candleEmitter({ address: 'cat:candle' }),
      oilLanternEmitter({ address: 'cat:lantern' }),
      forgeOrKilnEmitter({ address: 'cat:forge', apertureHalfAngleRad: 0.7 }),
      litWindowOrStreetEmitter({ address: 'cat:street', powerW: 150 }),
      neonTubeEmitter({ address: 'cat:neon', powerW: 20 }),
      screenEmitter({ address: 'cat:screen', powerW: 15 }),
      weldingEmitter({ address: 'cat:weld', weldAgeS: 1 }),
      reentryPlasmaEmitter({ address: 'cat:reentry' }),
      engineNozzleEmitter({ address: 'cat:engine', exhaustMode: 'chemical' }),
      radiatorEmitter({ address: 'cat:radiator' }),
      directedBeamEmitter({ address: 'cat:beam', wavelengthUm: 0.532, powerW: 50 }),
      warmWasteEmitter({ address: 'cat:waste' }),
      brownDwarfEmitter({ address: 'cat:brown-dwarf', radiusM: 7e7, temperatureK: 1300 }),
      hotGiantNightsideEmitter({ address: 'cat:hot-giant', radiusM: 9e7, nightTemperatureK: 1450 }),
      {
        id: 'cat:invented-crystal-organ',
        address: 'cat:invented-crystal-organ',
        label: 'Piezoelectric crystal lantern (invented data record)',
        family: 'ground',
        seed: 99,
        areaM2: 0.05,
        shape: { form: 'aperture', axis: [0, 1, 0], halfAngleRad: 0.4, bipolar: false },
        course: { form: 'pulse-train', periodS: 4.0, pulseDurationS: 0.6, decayS: 0.3 },
        surfaces: [{
          name: 'Warm crystal shell',
          areaShare: 1,
          temperatureK: 340,
          optics: { form: 'substance', substanceId: 'quartz' },
          excited: [{ form: 'line', name: 'Invented amber-teal twin peak', nuCenterHz: nuOfUm(0.512), sigmaHz: nuOfUm(0.512) * 0.02, watts: 3.5, source: 'Invented record proof' }],
          source: 'Invented record proof',
        }],
        source: 'Invented record proof',
      },
    ];
    for (const rec of catalogRecords) {
      let totalAllBands = 0;
      for (const band of TWELVE_BANDS) {
        const g = emitterGives(rec, steps(1), band);
        expect(g.ok, `${rec.id} ${band.id}`).toBe(true);
        if (g.ok) totalAllBands += g.value.totalWatts;
      }
      expect(totalAllBands, rec.id).toBeGreaterThan(0);
      const tVis = emitterTakes(rec, TWELVE_BANDS[5]!);
      expect(tVis.ok, `takes ${rec.id}`).toBe(true);
    }
  });
});
