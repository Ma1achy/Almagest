import { assert, describe, expect, it } from 'vitest';
import { TWELVE_BANDS, bandAroundUm } from '../../../../../../src/core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../../../src/core/physics/light/spectrum/domain';
import { unit } from '../../../../../../src/core/math/vec';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../../src/universe/common';
import { steps } from '../../../../../../src/universe/time/clock';
import { plugs } from '../../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { UniverseChanges } from '../../../../../../src/names/change/updates';
import { savingFor } from '../../../../../../src/session/saving/registry';
import light from '../../../../../../src/makers/shared/light/plug';
import {
  brownDwarfEmitter,
  candleEmitter,
  decayInIceEmitter,
  directedBeamEmitter,
  emitterGives,
  engineNozzleEmitter,
  fluorescentMineralEmitter,
  forgeOrKilnEmitter,
  hotGiantNightsideEmitter,
  hydrothermalVentEmitter,
  litWindowOrStreetEmitter,
  neonTubeEmitter,
  oilLanternEmitter,
  radiatorEmitter,
  reactorCerenkovEmitter,
  reentryPlasmaEmitter,
  screenEmitter,
  shockedStoneEmitter,
  sulphurFlameEmitter,
  surfaceSpotRadianceAt,
  warmWasteEmitter,
  weldingEmitter,
  type EmitterRecord,
} from '../../../../../../src/makers/shared/light/adapters/emit';
import {
  FUEL_PROFILES,
  LAVA_FORM_DEFAULTS,
  ashPlumeLitFromBelowEmitter,
  buildFireEmitters,
  lavaCoolingStateAt,
  lavaFissureEmitter,
  lavaFlowEmitter,
  lavaFountainEmitter,
  lavaLakeEmitter,
  lavaTubeSkylightEmitter,
  magmaWorldPatchEmitter,
  pillowLavaEmitter,
} from '../../../../../../src/makers/shared/fire';
import {
  airglowEmitter,
  lightningStrokeEmitter,
  localAuroraEmitter,
  meteorOrFallEmitter,
  noctilucentCloudEmitter,
} from '../../../../../../src/makers/land/weather/lightning';
import {
  deepSeaJellyEmitter,
  deepSeaLureEmitter,
  fireflySwarmEmitter,
  fungiGlowEmitter,
  glowWormEmitter,
  seaSparkleEmitter,
  starLifeLightEmitters,
  type StarLifeGlowFace,
} from '../../../../../../src/makers/life/light';
import {
  HOT_THRESHOLD_K,
  askGlowVerb,
  auditHotThings,
  compareNightAcrossViews,
  doctorGlow,
  gatherWorldGlow,
  type PlacedEmitter,
} from '../../../../../../src/makers/shared/light/feeds';
import type { AuroralOval } from '../../../../../../src/makers/cosmos/magnetism/records';

const VIS = TWELVE_BANDS[5]!;
const MIR = TWELVE_BANDS[7]!;

const WORLD_PARTS = { galaxy: '10/263/248/270/0', star: [0, 0, 0, 0, 24222] as const, body: 'C5' };
const WORLD_KEY = placeKey(WORLD_PARTS);
const PATCH_GROUND = { face: 5, level: 9, i: 103, j: 168 };
const PATCH_KEY = placeKey({ ...WORLD_PARTS, ground: PATCH_GROUND });

const thingKey = (thing: string) => placeKey({ ...WORLD_PARTS, ground: PATCH_GROUND, thing });

describe('all-that-glows end-to-end proof', () => {
  it('evaluates 28+ glowing kinds on generated world addresses across all 12 bands plus one invented data-only record', () => {
    const m = steps(600);
    const lavaBase = { seed: 11, areaM2: 400, startMoment: 0n, ambientK: 288 };
    const lake = lavaLakeEmitter({ ...lavaBase, address: thingKey('lava-lake') }, m);
    const flow = lavaFlowEmitter({ ...lavaBase, address: thingKey('lava-flow') }, m);
    const fissure = lavaFissureEmitter({ ...lavaBase, address: thingKey('lava-fissure') }, m);
    const fountain = lavaFountainEmitter({ ...lavaBase, address: thingKey('lava-fountain') }, m);
    const skylight = lavaTubeSkylightEmitter({ ...lavaBase, address: thingKey('lava-skylight') }, m);
    const pillow = pillowLavaEmitter({ ...lavaBase, address: thingKey('lava-pillow') }, m);
    const magma = magmaWorldPatchEmitter({ ...lavaBase, address: thingKey('magma-world') }, m);
    const ash = ashPlumeLitFromBelowEmitter({ ...lavaBase, address: thingKey('ash-plume') }, m);
    const woodFire = buildFireEmitters({
      address: thingKey('wood-fire'), seed: 11, areaM2: 60, fuel: FUEL_PROFILES.wood,
      fuelKgM2: 14, windMS: 5, rainMmH: 0, relativeHumidity: 0.4, oxygenShare: 0.21, ambientK: 288, startMoment: 0n,
    }, m);
    const gasFire = buildFireEmitters({
      address: thingKey('gas-flare'), seed: 12, areaM2: 4, fuel: FUEL_PROFILES['natural-gas'],
      fuelKgM2: 500, windMS: 3, rainMmH: 0, relativeHumidity: 0.5, oxygenShare: 0.21, ambientK: 288, startMoment: 0n,
    }, m);
    assert.isTrue(lake.ok);
    assert.isTrue(flow.ok);
    assert.isTrue(fissure.ok);
    assert.isTrue(fountain.ok);
    assert.isTrue(skylight.ok);
    assert.isTrue(pillow.ok);
    assert.isTrue(magma.ok);
    assert.isTrue(ash.ok);
    assert.isTrue(woodFire.ok);
    assert.isTrue(gasFire.ok);

    const oval: AuroralOval = {
      present: true, kind: 'global-oval', airSpecies: 'air', magneticAxis: [0, 0, 1],
      polewardColatitudeDeg: 14, centerColatitudeDeg: 20, equatorwardColatitudeDeg: 26,
      widthDeg: 12, antisunwardShiftDeg: 4, totalPowerW: 4e10, energyFluxMwM2: 15,
      electronEnergyKeV: 6, altitudeRangeKm: [90, 350], peakAltitudeKm: 115,
      substormPeriodS: 600, crustalPatches: [], moonFootprints: [],
    };
    const theta = (20 * Math.PI) / 180;
    const aurora = localAuroraEmitter({ address: thingKey('aurora'), seed: 11, oval, direction: [Math.sin(theta), 0, Math.cos(theta)], areaM2: 1e7 });
    const airglow = airglowEmitter({ address: thingKey('airglow'), seed: 11, areaM2: 1e6, surfacePressurePa: 101325, o2Share: 0.21 });
    const meteor = meteorOrFallEmitter({ address: thingKey('meteor'), seed: 11, startMoment: steps(599), kineticEnergyJ: 2e12, surfacePressurePa: 101325 });
    const nlc = noctilucentCloudEmitter({ address: thingKey('nlc'), seed: 11, areaM2: 1e7, noctilucentStrength: 0.7, solarElevationDeg: -10, starFluxWm2: 1361, starTemperatureK: 5772 });
    assert.isNotNull(aurora);
    assert.isNotNull(airglow);
    assert.isNotNull(meteor);
    assert.isNotNull(nlc);

    const mockStarLife: StarLifeGlowFace = {
      coverMean: 0.05,
      suitability: { imaginedEnabled: true },
      arc: { petrovaPowerOutW: 1e22, petrovaPowerBackW: 5e21, petrovaWavelengthM: 25.984e-6, shellTemperatureK: 369.565 },
    };
    const starLife = starLifeLightEmitters({ address: WORLD_KEY, seed: 11, starRadiusM: 6.957e8, face: mockStarLife, imaginedEnabled: true });

    const inventedThing: EmitterRecord = {
      id: thingKey('piezo-salt-prism'),
      address: thingKey('piezo-salt-prism'),
      label: 'Tidal-stressed halite prism (invented data record)',
      family: 'ground',
      seed: 777,
      areaM2: 0.8,
      shape: { form: 'surface', normal: [0, 0, 1] },
      course: { form: 'pulse-train', periodS: 12, pulseDurationS: 2.5, decayS: 1.5, baselineShare: 0.2 },
      surfaces: [{
        name: 'Stressed halite crystal',
        areaShare: 1,
        temperatureK: 315,
        optics: { form: 'material', material: 'salt' },
        excited: [{ form: 'line', name: 'Halite F-centre 468 nm glow', nuCenterHz: nuOfUm(0.468), sigmaHz: nuOfUm(0.468) * 0.03, watts: 2.4, basis: 'theory', source: 'Invented data-only record proof' }],
        source: 'Invented data-only record proof',
      }],
      source: 'Invented data-only record proof',
    };

    const twentyPlus: readonly { readonly rec: EmitterRecord; readonly at: bigint }[] = [
      { rec: lake.value, at: m },
      { rec: flow.value, at: m },
      { rec: fissure.value, at: m },
      { rec: fountain.value, at: m },
      { rec: skylight.value, at: m },
      { rec: pillow.value, at: m },
      { rec: magma.value, at: m },
      { rec: ash.value, at: m },
      { rec: woodFire.value.fire, at: m },
      { rec: gasFire.value.fire, at: m },
      { rec: lightningStrokeEmitter({ address: thingKey('lightning'), flash: { moment: m, offsetEastM: 0, offsetNorthM: 0, originAltitudeM: 3500, cloudToGround: true, strokeCount: 3, relativePower: 1, key: 19 }, stormBaseM: 1200, stormTopM: 11000 }), at: m + steps(0.0002) },
      { rec: aurora, at: m },
      { rec: airglow, at: m },
      { rec: meteor, at: meteor.course?.form === 'dated-window' ? meteor.course.dated.peak : m },
      { rec: nlc, at: m },
      { rec: fungiGlowEmitter({ address: thingKey('fungi'), seed: 11, clusterCount: 30, areaM2: 1, temperatureK: 288 }), at: m },
      { rec: seaSparkleEmitter({ address: thingKey('sea-sparkle'), seed: 11, areaM2: 200, mixedDepthM: 4, temperatureK: 290, windMS: 8, swimmerDisturbance01: 0.6, solarElevationDeg: -14 }), at: m },
      { rec: deepSeaLureEmitter({ address: thingKey('deep-lure'), seed: 11, count: 12, depthM: 800, temperatureK: 277 }), at: m },
      { rec: deepSeaJellyEmitter({ address: thingKey('deep-jelly'), seed: 11, count: 6, depthM: 600, temperatureK: 277 }), at: m },
      { rec: glowWormEmitter({ address: thingKey('glow-worm'), seed: 11, count: 50, areaM2: 2, temperatureK: 286, solarElevationDeg: -15, inCave: true }), at: m },
      { rec: fireflySwarmEmitter({ address: thingKey('fireflies'), seed: 11, count: 60, areaM2: 100, temperatureK: 295, solarElevationDeg: -12, speciesPeriodS: 4 }), at: steps(1.2) },
      { rec: hydrothermalVentEmitter({ address: thingKey('vent') }), at: m },
      { rec: sulphurFlameEmitter({ address: thingKey('sulphur') }), at: m },
      { rec: shockedStoneEmitter({ address: thingKey('shocked-stone') }), at: m },
      { rec: fluorescentMineralEmitter({ address: thingKey('uv-mineral'), uvIrradianceWm2: 15 }), at: m },
      { rec: decayInIceEmitter({ address: thingKey('ice-decay') }), at: m },
      { rec: reactorCerenkovEmitter({ address: thingKey('reactor-cerenkov') }), at: m },
      { rec: candleEmitter({ address: thingKey('candle') }), at: m },
      { rec: oilLanternEmitter({ address: thingKey('lantern') }), at: m },
      { rec: forgeOrKilnEmitter({ address: thingKey('forge') }), at: m },
      { rec: litWindowOrStreetEmitter({ address: thingKey('street') }), at: m },
      { rec: neonTubeEmitter({ address: thingKey('neon') }), at: m },
      { rec: screenEmitter({ address: thingKey('screen') }), at: m },
      { rec: weldingEmitter({ address: thingKey('weld'), weldAgeS: 1 }), at: m },
      { rec: engineNozzleEmitter({ address: thingKey('engine'), exhaustMode: 'fusion' }), at: m },
      { rec: reentryPlasmaEmitter({ address: thingKey('reentry') }), at: m },
      { rec: directedBeamEmitter({ address: thingKey('beam'), wavelengthUm: 0.532, powerW: 25 }), at: m },
      { rec: radiatorEmitter({ address: thingKey('radiator') }), at: m },
      { rec: warmWasteEmitter({ address: thingKey('warm-waste') }), at: m },
      { rec: brownDwarfEmitter({ address: WORLD_KEY, radiusM: 7e7, temperatureK: 1200 }), at: m },
      { rec: hotGiantNightsideEmitter({ address: WORLD_KEY, radiusM: 9e7, nightTemperatureK: 1500 }), at: m },
      { rec: starLife[1]!, at: m },
      { rec: inventedThing, at: m },
    ];

    expect(twentyPlus.length).toBeGreaterThanOrEqual(40);
    for (const { rec, at } of twentyPlus) {
      let bolometricW = 0;
      for (const band of TWELVE_BANDS) {
        const g = emitterGives(rec, at, band);
        assert.isTrue(g.ok, `${rec.id} ${band.id}`);
        bolometricW += g.value.totalWatts;
        if (g.value.totalWatts === 0) {
          expect(g.value.darkBecause).toMatch(/^Dark, because /);
        }
      }
      expect(bolometricW, rec.id).toBeGreaterThan(0);
    }

    const petrovaBand = bandAroundUm(25.984, 0.04, 'petrova');
    assert.isTrue(petrovaBand.ok);
    const pHit = emitterGives(starLife[1]!, m, petrovaBand.value);
    assert.isTrue(pHit.ok);
    expect(pHit.value.totalWatts).toBeCloseTo(1.5e22, -19);
  });

  it('tracks a lava lake through ten days with cooling crust, glowing cracks, mid-IR persistence and identical surface/lamp integral', () => {
    const lakeSpec = {
      ...LAVA_FORM_DEFAULTS.lake,
      address: thingKey('ten-day-lake'),
      seed: 42,
      areaM2: 20000,
      startMoment: 0n,
      endMoment: steps(2 * 86400),
      ambientK: 290,
      overturnPeriodS: 7200,
    };

    const readings = [0, 1, 2, 3, 5, 7, 10].map(day => {
      const moment = steps(day * 86400 + 20);
      const state = lavaCoolingStateAt(lakeSpec, moment);
      const rec = lavaLakeEmitter(lakeSpec, moment);
      assert.isTrue(rec.ok);
      const vis = emitterGives(rec.value, moment, VIS);
      const mir = emitterGives(rec.value, moment, MIR);
      assert.isTrue(vis.ok);
      assert.isTrue(mir.ok);
      return { day, moment, rec: rec.value, state, visW: vis.value.totalWatts, mirW: mir.value.totalWatts };
    });

    expect(readings[0]!.state.crustTemperatureK).toBeGreaterThan(950);
    expect(readings.at(-1)!.state.crustTemperatureK).toBeLessThan(650);
    expect(readings[0]!.visW).toBeGreaterThan(readings.at(-1)!.visW * 10);
    expect(readings.at(-1)!.mirW).toBeGreaterThan(2e6);

    const day5 = readings[4]!;
    const nu = nuOfUm(3.5);
    const crustSpot = surfaceSpotRadianceAt(day5.rec, 0.25, nu, day5.moment);
    const crackSpot = surfaceSpotRadianceAt(day5.rec, 1.0, nu, day5.moment);
    expect(crackSpot.layerName).toContain('lava cracks');
    const meanRad = (1 - day5.state.crackShare) * crustSpot.radianceWPerM2SrHz + day5.state.crackShare * crackSpot.radianceWPerM2SrHz;
    const narrow = { id: 'narrow', label: 'narrow', nuLoHz: nu * 0.999, nuHiHz: nu * 1.001, umLo: 3.496, umHi: 3.504, evLo: 0.354, evHi: 0.355 };
    const lamp = emitterGives(day5.rec, day5.moment, narrow);
    assert.isTrue(lamp.ok);
    const expectedW = day5.rec.areaM2 * Math.PI * meanRad * (narrow.nuHiHz - narrow.nuLoHz);
    expect(Math.abs(lamp.value.totalWatts / expectedW - 1)).toBeLessThan(0.01);
  });

  it('conserves the same night across orbit, hill and shore views with individual near flicker and collapsed far totals', () => {
    const moment = steps(900);
    const lakeRes = lavaLakeEmitter({ address: thingKey('night-lake'), seed: 11, areaM2: 400, startMoment: 0n, ambientK: 288 }, moment);
    const fireRes = buildFireEmitters({
      address: thingKey('night-campfire'), seed: 12, areaM2: 2, fuel: FUEL_PROFILES.wood,
      fuelKgM2: 25, windMS: 3, rainMmH: 0, relativeHumidity: 0.45, oxygenShare: 0.21, ambientK: 288, startMoment: 0n,
    }, moment);
    assert.isTrue(lakeRes.ok);
    assert.isTrue(fireRes.ok);

    const nightEmitters: PlacedEmitter[] = [
      { record: lakeRes.value, positionAt: [40, 20, 0], radiusM: 11 },
      { record: fireRes.value.fire, positionAt: [5, 0, 1], radiusM: 0.8, drivers: { windMS: 3 } },
      { record: oilLanternEmitter({ address: thingKey('shore-lantern'), seed: 13 }), positionAt: [2, 3, 1.5], radiusM: 0.05 },
      { record: seaSparkleEmitter({ address: thingKey('shore-sparkle'), seed: 14, areaM2: 300, mixedDepthM: 3, temperatureK: 288, windMS: 7, swimmerDisturbance01: 0.8, solarElevationDeg: -15 }), positionAt: [-12, 8, 0], radiusM: 10 },
      { record: fungiGlowEmitter({ address: thingKey('forest-fungi'), seed: 15, clusterCount: 80, areaM2: 4, temperatureK: 288 }), positionAt: [8, -6, 0.5], radiusM: 1 },
      { record: fireflySwarmEmitter({ address: thingKey('meadow-flies'), seed: 16, count: 120, areaM2: 50, temperatureK: 295, solarElevationDeg: -15, speciesPeriodS: 4 }), positionAt: [12, 4, 2], radiusM: 4 },
    ];

    const sample = { pixelRad: 0.001, normal: [0, 0, 1] as const, toEye: [0, 0, 1] as const, asymmetryG: 0.45 };
    const shoreSample = { pixelRad: 0.001, normal: unit([0, 1, 0.5]), toEye: unit([0, -10, 2]), asymmetryG: 0.45 };
    const comparison = compareNightAcrossViews(
      PATCH_KEY,
      nightEmitters,
      [
        { name: 'orbit', observerPositionM: [0, 0, 150000], sample: { ...sample, toEye: [0, 0, 1] } },
        { name: 'hill', observerPositionM: [0, -1800, 350], sample: { ...sample, toEye: unit([0, -1800, 350]) } },
        { name: 'shore', observerPositionM: [0, -10, 0.5], sample: shoreSample },
      ],
      moment,
      VIS,
    );
    assert.isTrue(comparison.ok);
    expect(comparison.value.intrinsicSumWatts).toBeGreaterThan(0);
    expect(comparison.value.levelSumWatts).toBeCloseTo(comparison.value.intrinsicSumWatts, 6);

    const [orbit, hill, shore] = comparison.value.views;
    assert.isDefined(orbit);
    assert.isDefined(hill);
    assert.isDefined(shore);

    expect(orbit.beamCount).toBe(1);
    expect(orbit.reading.lamps!.beams[0]!.address).toBe(PATCH_KEY);
    expect(orbit.relativePacketError).toBeLessThan(1e-6);
    expect(hill.relativePacketError).toBeLessThan(0.01);
    expect(shore.beamCount).toBeGreaterThan(1);
    expect(shore.relativePacketError).toBeLessThan(0.01);
    expect(shore.reading.lamps!.beams[0]!.airWm2Sr).toBeGreaterThan(0);
    expect(shore.reading.lamps!.beams[0]!.surfaceWm2).toBeGreaterThan(0);

    const moment2 = steps(900.18);
    const shoreLater = compareNightAcrossViews(
      PATCH_KEY,
      nightEmitters,
      [{ name: 'shore', observerPositionM: [0, -10, 0.5], sample: shoreSample }],
      moment2,
      VIS,
    );
    assert.isTrue(shoreLater.ok);
    expect(shoreLater.value.views[0]!.packedIrradianceWm2).not.toBe(shore.packedIrradianceWm2);
  });

  it('catches and names any planted hot thing (> 700 K) that has no lamp record and answers glow verbs with units', () => {
    const lake = lavaLakeEmitter({ address: thingKey('active-lake'), seed: 3, areaM2: 500, startMoment: 0n }, steps(60));
    assert.isTrue(lake.ok);
    const hotThings = [
      { address: thingKey('active-lake'), name: 'Active lava lake', temperatureK: 1420, source: 'crust' },
      { address: thingKey('planted-hot-vent'), name: 'Planted unlit magma conduit', temperatureK: 1150, source: 'planted-test' },
      { address: thingKey('cool-rock'), name: 'Ambient basalt', temperatureK: 290, source: 'ground' },
    ];

    expect(HOT_THRESHOLD_K).toBe(700);
    const audit = auditHotThings(hotThings, [lake.value], steps(60));
    expect(audit.state).toBe('fault');
    expect(audit.missing).toHaveLength(1);
    expect(audit.missing[0]!.address).toBe(thingKey('planted-hot-vent'));
    expect(audit.missing[0]!.temperatureK).toBe(1150);
    expect(audit.missing[0]!.says).toContain('Planted unlit magma conduit');
    expect(audit.missing[0]!.says).toContain('700 K');

    const failedDoctor = doctorGlow({ things: hotThings, emitters: [lake.value], moment: steps(60) });
    expect(failedDoctor.ok).toBe(false);
    if (!failedDoctor.ok) {
      expect(failedDoctor.error.kind).toBe('unlit-hot-things');
    }

    const healthyDoctor = doctorGlow({ things: [hotThings[0]!, hotThings[2]!], emitters: [lake.value], moment: steps(60) });
    expect(healthyDoctor.ok).toBe(true);

    const atVerb = askGlowVerb('at', { address: PATCH_KEY, moment: steps(60), cellAreaM2: 500, emitters: [lake.value], band: MIR });
    const whyVerb = askGlowVerb('why', { address: PATCH_KEY, moment: steps(60), cellAreaM2: 500, emitters: [lake.value], band: MIR });
    const ovVerb = askGlowVerb('overlay', { address: PATCH_KEY, moment: steps(60), cellAreaM2: 500, emitters: [lake.value], band: MIR });
    const docVerb = askGlowVerb('doctor', { address: PATCH_KEY, moment: steps(60), cellAreaM2: 500, emitters: [lake.value], hotThings });
    assert.isTrue(atVerb.ok);
    assert.isTrue(whyVerb.ok);
    assert.isTrue(ovVerb.ok);
    assert.isTrue(docVerb.ok);
    if (atVerb.value.action === 'at') {
      expect(atVerb.value.field.unit).toBe('W/m²');
      expect(atVerb.value.field.fluxWm2).toBeGreaterThan(1000);
    }
    if (whyVerb.value.action === 'why') {
      expect(whyVerb.value.rows[0]!.unit).toBe('W');
      expect(whyVerb.value.rows[0]!.totalWatts).toBeGreaterThan(1e5);
    }
    if (ovVerb.value.action === 'overlay') {
      expect(ovVerb.value.overlay.viewId).toBe('glow-sources');
      expect(ovVerb.value.overlay.unit).toBe('W/m²');
      expect(ovVerb.value.overlay.log10FluxWm2).toBeGreaterThan(3);
    }
    if (docVerb.value.action === 'doctor') {
      expect(docVerb.value.report.state).toBe('fault');
    }
  });

  it('gathers glow from a real seeded catalogue world via faces while keeping peoples and imagined life off by default', async () => {
    const seed = 11;
    const saving = savingFor(new UniverseChanges({ seed }), plugs).plug;
    const reader = {
      ...light,
      reads: ['ages', 'ground', 'crust', 'weather', 'climate', 'life', 'magnetism', 'stars', 'star-life', 'peoples', 'works'],
    } as const;
    const take = facesFor(plugs.map(p => p.id === saving.id ? saving : p), { seed, how: NONE })(reader);
    const dir = unit([-305, -175, -512]);
    const gathered = await gatherWorldGlow(
      take,
      { address: WORLD_KEY, moment: 0n },
      { spot: { direction: dir, cellM: 1000 }, how: NONE, includeSpace: true },
    );
    assert.isTrue(gathered.ok, JSON.stringify(gathered.ok ? null : gathered.error));
    expect(gathered.value.notes.some(n => n.face === 'peoples' && n.state === 'off')).toBe(true);
    expect(gathered.value.notes.some(n => n.face === 'star-life' && n.state === 'off')).toBe(true);
    expect(gathered.value.notes.some(n => n.face === 'ages' && n.state === 'read')).toBe(true);
    for (const item of gathered.value.emitters) {
      const g = emitterGives(item.record, 0n, MIR, item.drivers);
      assert.isTrue(g.ok);
    }
  }, 120000);
});
