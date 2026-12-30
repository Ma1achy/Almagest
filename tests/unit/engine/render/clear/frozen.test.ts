import { picturePath } from '../../../helpers/picture-path';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { PARTICLE_DESIGNS } from '../../../../../src/makers/shared/particles/designs';
import { expect, it } from 'vitest';
import { linearToSrgbScalar } from '../../../../../src/core/physics/light/srgb.twin';
import { AtmosphericAir, bakePhysicalSkyDome, EARTH_AIR } from '../../../../../src/engine/render/clear/air';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { buildSpectralWaterMedium } from '../../../../../src/engine/render/clear/spectral-water';
import { solveUnderwaterLightField } from '../../../../../src/engine/render/clear/water-field';
import { frozenGrid } from '../../../../../src/engine/render/clear/frozen-grid';
import { liquidOpticsInBands, opticalRecordFromSubstance } from '../../../../../src/engine/render/clear/optics';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { cover, noise2D, plane, region } from '../../../../../src/makers/land/terrain/landforms/water/region';
import { dress, glacierSampler, ice, type Ice } from '../../../../../src/makers/land/terrain/landforms/water/ice/glacier';
import { iceFront } from '../../../../../src/makers/land/terrain/landforms/water/ice/icefront';
import { floatingSection } from '../../../../../src/makers/land/terrain/landforms/water/ice/lid';
import { glacierSection } from '../../../../../src/makers/land/terrain/landforms/water/ice/section';
import { firnDensityKgM3 } from '../../../../../src/makers/land/terrain/landforms/water/ice/strata';
import { opening } from '../../../../../src/makers/land/terrain/landforms/water/ice/strain';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import { iceAt } from '../../../../../src/makers/land/waters/sea/ice';
import { writePng } from '../../../../../tools/cli/png.mjs';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl, runNativeClear } from './native-clear';

const burial = { temperatureK: 266, accumulationWaterMPerYear: 1, snowDensityKgM3: 400, ageYears: 50 };
const materials = {
  crystal: valueOf(opticalRecordFromSubstance('clear ice', visibleBands)),
  dirt: valueOf(opticalRecordFromSubstance('basalt', visibleBands)),
  snow: valueOf(opticalRecordFromSubstance('old snow', visibleBands)),
  grainRadiusM: 0.004, bubbleRadiusM: 0.001, dirtRadiusM: 0.003,
};
const channels = valueOf(channelsOf(visibleBands));

it('opens only positive principal strain across flow and limits cracking by thickness', () => {
  const g: Ice = { H: plane(5, 80), u: plane(5, 20), sx: plane(5, 1), sy: plane(5), rub: plane(5), c: new Float64Array(25), cn: 5 };
  g.u[13] = 22;
  const hot = opening(g, 12, 5, 10, 9.81, 273.15);
  const cold = opening(g, 12, 5, 10, 9.81, 258);
  expect(hot.extensionPerYear).toBeCloseTo(0.1);
  expect(hot.normalRad).toBe(0);
  expect(cold.depthM).toBeGreaterThan(hot.depthM);
  expect(cold.spacingM).toBeGreaterThan(hot.spacingM);
  g.H[12] = 4;
  expect(opening(g, 12, 5, 10, 9.81, 258).depthM).toBe(4);
  g.u[13] = 18;
  expect(opening(g, 12, 5, 10, 9.81, 258).depthM).toBe(0);
  expect(firnDensityKgM3({ ...burial, ageYears: 0 }, 0)).toBe(400);
  expect(firnDensityKgM3(burial, 30)).toBeGreaterThan(firnDensityKgM3(burial, 0));
});

it.runIf(nativeAble)('measures more optical depth through snow on the same ice', () => {
  const sample = (snowM: number) => {
    const scene = new ClearScene({ width: 1, height: 1, focalPx: 100 }, visibleBands, channels);
    scene.addSdfBrick(valueOf(frozenGrid({ ...materials, leastM: [-0.4, -0.4, 0.5], dims: [9, 9, 31], cellM: 0.1,
      siteM: ([x, y, z]) => [x, y, z], section: () => z => ({
        depthM: 2 - z, snowM, distanceM: Math.max(1 - z, z - 2 - snowM), debris: 0, bubbleFraction: 0,
      }) })));
    return probeClearWgsl(`
      let dir = vec3f(0,0,1);
      let hit = clr_hit_sdf_brick(0u, vec3f(0), dir, 0.001, 4.0, dir);
      let path = clr_layer_path(hit, dir, 0.001);
      let km = clr_km_back_and_through(path.xyz, vec3f(path.w), 1.0);
      probe_out[idx] = vec4f(km.back, path.w);
    `, scene, new Float32Array(4), 1, 1);
  };
  const bare = sample(0), snow = sample(0.3);
  expect(bare[0]!).toBeGreaterThan(snow[0]!);
  expect(snow[3]!).toBeGreaterThan(bare[3]!);
});

function lake(seed: number, address: string) {
  const r = region(address, 384, 0.125, seed);
  const reading = iceAt(LIQUID_RECORDS.water, [0, 0, 1], r.R, 270, 0, 0.1, 5, 11, 101325, seed, r.dx);
  iceFront(r, { front: () => 54, cliff: 35, shelf: false, bergs: 0, brash: 1 });
  const snow = cover(r, 'snow');
  for (let i = 0; i < snow.length; i++) snow[i] = Math.max(0, noise2D((i % r.n) / 32, Math.floor(i / r.n) / 32, seed));
  return floatingSection(r, reading, address, { waterLevelM: 0, gapM: 0.85, refrozenM: 0.18,
    snowM: 0.2, columnRadiusM: 0.035, columnSpacingM: 0.7, bubbleFraction: 0.01 });
}

it('reproduces the same lower ice boundary and varies it with address', () => {
  const column = (address: string) => {
    const section = lake(5, address);
    return Array.from({ length: 100 }, (_, i) => section(10 + i / 10, 10)(-3).distanceM);
  };
  const depths = column('a');
  expect(depths).toEqual(column('a'));
  expect(depths).not.toEqual(column('b'));
  expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(0.5);
});

const pictureSeeds = [5, 53].filter(seed => process.env.CHECK_ICE === '1' || String(seed) === process.env.CHECK_ICE);
it.runIf(nativeAble && pictureSeeds.length > 0).each(pictureSeeds)('draws frozen forms from the terrain and water makers at seed %i', seed => {
  const lakeView = seed === 5;
  const width = 1152, height = 648;
  const scene = new ClearScene({ width, height, focalPx: width / (2 * Math.tan((lakeView ? 85 : 72) * Math.PI / 360)) }, visibleBands, channels);
  // source: dive/scenes.rs:30, camera.rs:6 and sky.rs:11, solar and view angles in degrees.
  const pitch = (lakeView ? 10 : 0) * Math.PI / 180;
  const el = 26 * Math.PI / 180, az = 50 * Math.PI / 180;
  const up: Vector3 = [0, -Math.cos(pitch), Math.sin(pitch)];
  const forward: Vector3 = [0, Math.sin(pitch), Math.cos(pitch)];
  const air = new AtmosphericAir(EARTH_AIR, lakeView
    ? [-Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el)] : [0.8, -0.3, 0.44]);
  scene.skyDome = { dome: bakePhysicalSkyDome(air, { width: 64, height: 32 }), east: [1, 0, 0], north: forward,
    up, eyeHeightM: 0, horizonFloorWm2Sr: [0, 0, 0], enableVeil: false };
  if (lakeView) {
    const water = liquidOpticsInBands(LIQUID_RECORDS.water, { chlorophyllMgM3: 0.06, siltGM3: 0, chalkPerM: 0, cdomPerM: 0 }, visibleBands);
    const { body, emission } = PARTICLE_DESIGNS.plankton!.parts;
    const radiusM = (body.diameterRangeM[0] + body.diameterRangeM[1]) / 4;
    const numberPerM3 = emission.ratePerM2PerS / Math.abs(emission.initialVelocityMps[2]);
    const scatteringShare = numberPerM3 * Math.PI * radiusM ** 2 / water.particulateScatteringPerM[1];
    scene.addMedium({ address: 'water', shape: { type: 'half-space', normal: up, offsetM: 3.9 },
      suspension: { seed, timeS: 30, eyeM: [24, 4, -3.9], right: [1, 0, 0], down: [0, forward[1], up[1]], forward: [0, forward[2], up[2]],
        populations: [{ address: 'marine snow', radiusM, numberPerM3, scatteringShare, velocityMps: [...emission.initialVelocityMps] }] },
      ...water, scatteringPerM: water.particulateScatteringPerM, asymmetryG: 0.85,
      ambientIrradianceWm2: scene.skyDome.dome.skyAmbientRgb, emissionWm3Sr: [0, 0, 0] });
    const medium = buildSpectralWaterMedium(LIQUID_RECORDS.water, { chlorophyllMgM3: 0.06, siltGM3: 0, chalkPerM: 0, cdomPerM: 0 });
    const dark = medium.bands.bandMean(() => 0);
    const sky = medium.bands.liftRgb(air.skyAmbientRgb);
    const direct = medium.bands.liftRgb(air.directSunRgb);
    // source: dive/scenes.rs under-ice pass and horizontal irradiance.
    const lid = sky.map((v, i) => (v + direct[i]! * air.sunDirUpZ[2]) * 0.05 / Math.PI);
    const field = solveUnderwaterLightField(medium, { sunInWater: [0, 0, 1], sunIrradiance8: dark,
      skyRadiance8: () => dark, iceLidRadiance8: lid }, 14.75, dark, { polarBins: 8, azimuthBins: 12 });
    scene.lightField = { field, mediumIndex: 0, east: [1, 0, 0], north: forward, up,
      surfaceOffsetM: 3.9, radianceScale: 1 };
    scene.addSdfBrick(valueOf(frozenGrid({ ...materials, leastM: [-18, -4.875, 0], dims: [289, 98, 305], cellM: 0.125,
      section: lake(seed, 'shelf'), siteM: ([x, y, z]) => [24 + x, 4 + y * forward[1] + z * forward[2], -3.9 + y * up[1] + z * up[2]] })));
  } else {
    const r = region('glacier', 128, 24, seed);
    const centre = r.n * r.dx / 2;
    for (let i = 0; i < r.rock.length; i++) {
      const x = (i % r.n) * r.dx - centre, y = Math.floor(i / r.n) * r.dx - centre;
      r.rock[i] = 1500 + 0.15 * y + 0.00025 * x * x + 35 * noise2D(x / 420, y / 360, seed);
    }
    const climate = { ela: 1430, grad: 0.007, cap: 2.6, melt: 10, carve: 170, rounds: 1, now: 0 };
    const g = ice(r, climate, climate.ela);
    dress(r, climate, g, null);
    const at = glacierSampler(r.n, r.dx);
    let best = 0, east = centre, north = centre;
    for (let y = 20; y < r.n - 20; y++) for (let x = 20; x < r.n - 20; x++) {
      const i = x + y * r.n;
      const strain = opening(g, i, r.n, r.dx, r.g, burial.temperatureK);
      if (strain.extensionPerYear > best && g.H[i]! > 60 && g.H[i - 2 * r.n]! > 60) {
        best = strain.extensionPerYear;
        east = x * r.dx;
        north = (y - 2) * r.dx;
      }
    }
    const eyeM = at(r.rock, east, north) + at(r.ice, east, north) + 5;
    const section = glacierSection(r, g, 'valley', { ...burial, freshSnowM: 0.35, meltWaterM: 0.5 });
    scene.addSdfBrick(valueOf(frozenGrid({ ...materials, burial, section, leastM: [-90, -32, 0],
      dims: [361, 105, 241], cellM: 0.5, siteM: ([x, y, z]) => [east + x, north + z, eyeM - y] })));
  }
  const rendered = runNativeClear(scene, 3);
  expect(rendered.radianceWm2Sr.every(Number.isFinite)).toBe(true);
  expect(rendered.depthM.some(d => d > 0 && d < 100)).toBe(true);
  const pixels = Uint8Array.from(rendered.radianceWm2Sr, v => Math.round(255 * linearToSrgbScalar(v * (lakeView ? 20 : 3))));
  const path = picturePath('CHECK-' + seed + '.png');
  if (path) writePng(path, width, height, pixels);
}, 120000);

it.runIf(nativeAble)('allows a closed cavity to lose its entire sky hemisphere', () => {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 10 }, visibleBands, channels);
  scene.addSdfBrick(valueOf(frozenGrid({ ...materials, leastM: [-1, -1, -1], dims: [21, 21, 21], cellM: 0.1,
    siteM: p => p, section: (x, y) => z => ({ distanceM: 0.5 - Math.hypot(x, y, z),
      depthM: 0, snowM: 0, debris: 0, bubbleFraction: 0 }) })));
  const visible = probeClearWgsl(`
    probe_out[idx] = vec4f(clr_solid_environment(vec3f(0,0,-0.5), vec3f(0,0,1), -1).w);
  `, scene, new Float32Array(4), 1, 1);
  expect(visible[0]).toBe(0);
});

it('leaves a closed snow bridge above an opening and removes cracks under compression', () => {
  const r = region('valley', 64, 6, 198);
  const g: Ice = { H: plane(64, 90), u: plane(64), sx: plane(64, 1), sy: plane(64), rub: plane(64),
    c: new Float64Array(4096), cn: 64 };
  r.ice.fill(90);
  cover(r, 'snow').fill(1);
  const extend = (sign: number) => {
    for (let i = 0; i < g.u.length; i++) g.u[i] = 100 + sign * (i % r.n);
    return glacierSection(r, g, 'icefield', { ...burial, freshSnowM: 4, meltWaterM: 0 });
  };
  const section = extend(1);
  const slots: [number, number][] = [];
  for (let x = 60; x < 300; x += 2) for (let y = 60; y < 300; y += 2) {
    const column = section(x, y);
    if (column(88).distanceM > 0) {
      slots.push([x, y]);
      expect(column(92).distanceM).toBeLessThan(0);
    }
  }
  expect(slots.length).toBeGreaterThan(0);
  const compressed = extend(-1);
  for (const [x, y] of slots) expect(compressed(x, y)(88).distanceM).toBeLessThan(0);
});

it('leaves no snow or brash in unfrozen water and seeds the bubble columns by address', () => {
  const r = region('basin', 64, 1, 7);
  cover(r, 'snow').fill(1);
  const lid = (temperatureK: number, address: string) => {
    const reading = iceAt(LIQUID_RECORDS.water, [0, 0, 1], r.R, temperatureK, 0, 0.1, 5, 11, 101325, r.seed, r.dx);
    return floatingSection(r, reading, address, { waterLevelM: 0, gapM: 0.1, refrozenM: 0.1,
      snowM: 0.2, columnRadiusM: 0.15, columnSpacingM: 1, bubbleFraction: 0.01 });
  };
  const warm = lid(290, 'basin');
  expect(warm(5, 7)(0).distanceM).toBeGreaterThan(0);
  expect(warm(5, 7)(0).snowM).toBe(0);
  const pattern = (name: string) => {
    const sample = lid(266, name);
    return Array.from({ length: 1024 }, (_, i) => sample(10 + i % 32 / 10, 10 + Math.floor(i / 32) / 10)(0).bubbleFraction > 0);
  };
  expect(pattern('basin')).not.toEqual(pattern('lake'));
});

it('filters exposed surface relief through snow cover and the receiving grid footprint', () => {
  const r = region('basin', 32, 6, 9);
  r.ice.fill(80);
  const g: Ice = { H: r.ice, u: plane(32), sx: plane(32), sy: plane(32), rub: plane(32), c: new Float64Array(1024), cn: 32 };
  const section = glacierSection(r, g, 'valley', { ...burial, freshSnowM: 0.2, meltWaterM: 0 });
  expect(section(70, 70, 0.8)(80).depthM).toBe(0);
  expect(section(70, 70, 0.05)(80).depthM).not.toBe(0);
  cover(r, 'snow').fill(1);
  expect(section(70, 70, 0.05)(80).depthM).toBe(0);
});

it('samples the same site exactly once for geometry and optical coefficients, even across a thin roof', () => {
  let samples = 0;
  const brick = valueOf(frozenGrid({ ...materials, leastM: [0, 0, 0], dims: [8, 8, 8], cellM: 0.1,
    siteM: p => p, section: () => z => {
      samples++;
      return { distanceM: z === 0 ? -0.01 : 2, depthM: 0, snowM: 0, debris: 0, bubbleFraction: 0 };
    } }));
  expect(samples).toBe(512);
  expect(brick.distances[0]).toBeCloseTo(-0.01, 6);
});

it.runIf(nativeAble)('admits diffuse sky through the top of an ice lid above a dark water field', () => {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 100 }, visibleBands, channels);
  const water = buildSpectralWaterMedium(LIQUID_RECORDS.water, { chlorophyllMgM3: 0, siltGM3: 0, chalkPerM: 0, cdomPerM: 0 });
  const black = water.bands.bandMean(() => 0);
  const field = solveUnderwaterLightField(water, { sunInWater: [0, 0, 1], sunIrradiance8: black,
    skyRadiance8: () => black, iceLidRadiance8: black }, 10, black, { polarBins: 4, azimuthBins: 6 });
  scene.lightField = { field, mediumIndex: 0, east: [1, 0, 0], north: [0, -1, 0], up: [0, 0, 1],
    surfaceOffsetM: 2, radianceScale: 1 };
  scene.sky = { up: [0, 0, 1], sunDir: [0, 0, 1], sunDiscRad: 0.005, sunRadianceWm2Sr: [0, 0, 0],
    zenithWm2Sr: [1, 1, 1], horizonWm2Sr: [1, 1, 1], groundWm2Sr: [0, 0, 0] };
  scene.addMedium({ address: 'below', shape: { type: 'half-space', normal: [0, 0, 1], offsetM: 2 },
    refractiveIndex: water.refractiveIndex, absorptionPerM: [0, 0, 0], scatteringPerM: [0, 0, 0],
    molecularScatteringPerM: [0, 0, 0], emissionWm3Sr: [0, 0, 0], ambientIrradianceWm2: [0, 0, 0], asymmetryG: 0 });
  scene.addSdfBrick(valueOf(frozenGrid({ ...materials, leastM: [-0.4, -0.4, 0.5], dims: [9, 9, 21], cellM: 0.1,
    siteM: p => p, section: () => z => ({ depthM: 2 - z, snowM: 0, distanceM: Math.max(1 - z, z - 2), debris: 0, bubbleFraction: 0 }) })));
  const light = runNativeClear(scene).radianceWm2Sr;
  expect(light[0]).toBeGreaterThan(0);
  expect(light[0]).toBeLessThan(1);
});

it('visits aligned columns once and preserves site coordinates for an inclined grid', () => {
  for (const pitch of [0, 0.1]) {
    let columns = 0;
    const brick = valueOf(frozenGrid({ ...materials, leastM: [0, 0, 0], dims: [5, 7, 9], cellM: 1,
      siteM: ([x, y, z]) => [x, z + y * pitch, -y], section: (east, north) => {
        columns++;
        return z => ({ distanceM: z + east + north, snowM: 0, depthM: -z, bubbleFraction: 0, debris: 0 });
      } }));
    expect(columns).toBe(5 * 9 * (pitch === 0 ? 1 : 7));
    expect(brick.distances[314]).toBeCloseTo(4 + 8 + 6 * pitch - 6, 5);
  }
});
