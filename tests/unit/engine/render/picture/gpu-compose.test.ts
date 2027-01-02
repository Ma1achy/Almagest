import { expect, it } from 'vitest';
import { each } from '../../../../../src/core/math/geometry/components';
import { phaseCs } from '../../../../../src/core/physics/light/phase.twin';
import { bandRadiance } from '../../../../../src/engine/render/light/planck-table';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf, inWatts } from '../../../../../src/engine/render/picture/bands';
import { meterRadiance, neutral, record } from '../../../../../src/engine/render/picture/camera';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { packLightScene } from '../../../../../src/engine/render/picture/pack';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import { pixelSr } from '../../../../../src/engine/render/picture/target';
import { valueOf } from '../../../names/value';
import { runGpuPicture } from './wgsl-run';

const channels = valueOf(channelsOf(visibleBands));

// source: ten bits for the root of the share of a point's light that comes through
const POINT_SHARE = 2e-3;

it('matches exact CPU radiative transfer in WGSL across depth-ordered surfaces, volumes, discs and far light', () => {
  const view = { width: 18, height: 18, focalPx: 18 };
  const scene = new LightScene(view, visibleBands, channels);
  scene.add({ kind: 'far', address: 'far-web', radianceWm2Sr: [0.05, 0.04, 0.03] });
  scene.add({
    kind: 'volume', address: 'mist', shape: { type: 'slab', fromM: 1, toM: 7, bounds: { left: 2, top: 2, right: 16, bottom: 16 } },
    emissionWm3Sr: [0.5, 0.25, 0], scatteringWm3Sr: [0.25, 0.125, 0], extinctionPerM: [0.2, 0.05, 0.4],
  });
  scene.add({
    kind: 'volume', address: 'dust', shape: { type: 'slab', fromM: 2, toM: 4, bounds: { left: 4, top: 4, right: 14, bottom: 14 } },
    emissionWm3Sr: [0, 0, 0], scatteringWm3Sr: [0.3, 0.1, 0.05], extinctionPerM: [0.5, 0.3, 0.2],
  });
  scene.add({
    kind: 'surface', address: 'front-bed', shape: { type: 'hit', distanceM: 0.5, bounds: { left: 14, top: 14, right: 16, bottom: 16 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [2, 1, 0.5], transmission: [0, 0, 0], motionPx: [1.5, -0.5],
  });
  scene.add({
    kind: 'surface', address: 'ice', shape: { type: 'hit', distanceM: 3, bounds: { left: 6, top: 6, right: 12, bottom: 12 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [0.1, 0.2, 0.3], transmission: [0.5, 0.6, 0.8],
  });
  scene.add({
    kind: 'surface', address: 'moon', shape: { type: 'hit', distanceM: 5, bounds: { left: 8, top: 8, right: 11, bottom: 11 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [3, 4, 5], transmission: [0, 0, 0],
  });
  scene.add({
    kind: 'point', address: 'star-mid', centreM: [0, 0, 3.5], radiusM: 0, irradianceWm2: [0.01, 0.02, 0.03],
  });
  scene.add({
    kind: 'volume', address: 'faint-gas', shape: { type: 'slab', fromM: 0, toM: 2, bounds: { left: 0, top: 0, right: 2, bottom: 2 } },
    emissionWm3Sr: [1e-22, 0, 0], scatteringWm3Sr: [0, 0, 0], extinctionPerM: [1e-22, 0, 0],
  });

  const ref = traceReference(scene);
  const gpu = runGpuPicture(scene);
  const batched = runGpuPicture(scene, { tilesPerBatch: 1 });

  expect(batched.radianceWm2Sr).toEqual(gpu.radianceWm2Sr);
  expect(batched.samples).toEqual(gpu.samples);
  expect(batched.depthM).toEqual(gpu.depthM);
  expect(batched.transmission).toEqual(gpu.transmission);

  for (let i = 0; i < view.width * view.height; i++) {
    for (let c = 0; c < 3; c++) {
      const expected = ref.radianceWm2Sr[3 * i + c]!;
      const actual = gpu.radianceWm2Sr[3 * i + c]!;
      if (expected > 1e-20) expect(Math.abs(actual / expected - 1)).toBeLessThan(POINT_SHARE);
      else expect(actual).toBeCloseTo(expected, 12);
      expect(gpu.transmission[3 * i + c]!).toBeCloseTo(ref.transmission[3 * i + c]!, 5);
    }
    expect(gpu.samples[i]).toBe(ref.samples[i]);
    if (Number.isFinite(ref.depthM[i]!)) expect(gpu.depthM[i]!).toBeCloseTo(ref.depthM[i]!, 4);
    else expect(gpu.depthM[i]).toBe(Infinity);
  }
  const frontIdx = 15 * view.width + 15;
  expect(gpu.motionPx[2 * frontIdx]).toBeCloseTo(1.5, 5);
  expect(gpu.motionPx[2 * frontIdx + 1]).toBeCloseTo(-0.5, 5);
  expect(gpu.samples[frontIdx]).toBe(1);
});

it('proves a 1,400 K lava patch in a cooler crust is not added a second time as a lamp', () => {
  const view = { width: 16, height: 16, focalPx: 16 };
  const distanceM = 10;
  const lavaEmitWm2Sr = inWatts(channels, each(c => bandRadiance(visibleBands, c, 1400)));
  const crustEmitWm2Sr = inWatts(channels, each(c => bandRadiance(visibleBands, c, 300)));
  expect(lavaEmitWm2Sr[0]).toBeGreaterThan(1);
  expect(lavaEmitWm2Sr[0]).toBeGreaterThan(lavaEmitWm2Sr[2]! * 10);

  const build = (withDuplicateLamp: boolean) => {
    const scene = new LightScene(view, visibleBands, channels);
    const patchAddress = 'world>ground>lava-1400k';
    const crustAddress = 'world>ground>crust-300k';
    const patchId = scene.emitterId(patchAddress);
    const crustId = scene.emitterId(crustAddress);
    const skyRefl: [number, number, number] = [0.002, 0.0025, 0.003];
    const patchAreaM2 = 1.0;
    const patchPowerW: [number, number, number] = each(c => Math.PI * lavaEmitWm2Sr[c]! * patchAreaM2);
    const neighborDistM = 2.0;
    const crustAlbedo = 0.15;
    const lavaBounceOnCrust: [number, number, number] = each(c =>
      crustAlbedo / Math.PI * patchPowerW[c]! / (4 * Math.PI * neighborDistM * neighborDistM));

    scene.add({
      kind: 'surface', address: patchAddress, emitterId: patchId,
      shape: { type: 'hit', distanceM, bounds: { left: 6, top: 6, right: 10, bottom: 10 } },
      emittedWm2Sr: lavaEmitWm2Sr, reflectedWm2Sr: skyRefl, transmission: [0, 0, 0],
    });
    scene.add({
      kind: 'surface', address: crustAddress, emitterId: crustId,
      shape: { type: 'hit', distanceM, bounds: { left: 0, top: 0, right: 6, bottom: 16 } },
      emittedWm2Sr: crustEmitWm2Sr, reflectedWm2Sr: each(c => skyRefl[c]! + lavaBounceOnCrust[c]!), transmission: [0, 0, 0],
    });
    if (withDuplicateLamp) {
      scene.add({
        kind: 'point', address: patchAddress, emitterId: patchId,
        centreM: [0, 0, distanceM], radiusM: 0,
        irradianceWm2: each(c => patchPowerW[c]! / (4 * Math.PI * distanceM * distanceM)),
      });
    }
    return scene;
  };

  const withoutLamp = runGpuPicture(build(false));
  const withLamp = runGpuPicture(build(true));
  const refWithLamp = traceReference(build(true));

  const lavaPixel = 8 * view.width + 8;
  const crustPixel = 8 * view.width + 2;

  for (let c = 0; c < 3; c++) {
    expect(withLamp.radianceWm2Sr[3 * lavaPixel + c]!).toBeCloseTo(withoutLamp.radianceWm2Sr[3 * lavaPixel + c]!, 5);
    expect(withLamp.radianceWm2Sr[3 * lavaPixel + c]! / refWithLamp.radianceWm2Sr[3 * lavaPixel + c]!).toBeCloseTo(1, 5);
    expect(withLamp.radianceWm2Sr[3 * lavaPixel + c]!).toBeGreaterThan(withLamp.radianceWm2Sr[3 * crustPixel + c]!);
  }
  expect(withLamp.radianceWm2Sr[3 * crustPixel]!).toBeGreaterThan(0.002);
  expect(withLamp.radianceWm2Sr[3 * crustPixel]!).toBeGreaterThan(withLamp.radianceWm2Sr[3 * crustPixel + 2]!);
});

it('proves a thin emitting and scattering flame before a star passes starlight and suppresses its own lamp', () => {
  const view = { width: 9, height: 9, focalPx: 9 };
  const starDistM = 1e11;
  const starPowerW: [number, number, number] = [4e25, 4.5e25, 4.2e25];
  const starIrrad: [number, number, number] = each(c => starPowerW[c]! / (4 * Math.PI * starDistM * starDistM));
  const flameFromM = 4, flameToM = 5, lengthM = flameToM - flameFromM;
  const flameEmit: [number, number, number] = [2.0, 0.8, 0.15];
  const flameExt: [number, number, number] = [0.25, 0.30, 0.35];
  const flameScatPerM: [number, number, number] = [0.05, 0.06, 0.07];
  const asymmetryG = 0.6;

  const build = (withDuplicateFlameLamp: boolean) => {
    const scene = new LightScene(view, visibleBands, channels);
    const flameId = scene.emitterId('camp>flame');
    const starId = scene.emitterId('sky>star');
    scene.add({
      kind: 'volume', address: 'camp>flame', emitterId: flameId,
      shape: { type: 'slab', fromM: flameFromM, toM: flameToM },
      emissionWm3Sr: flameEmit,
      extinctionPerM: flameExt,
      scatteringWm3Sr: [0, 0, 0],
      scatteringPerM: flameScatPerM,
      asymmetryG,
    });
    scene.add({
      kind: 'point', address: 'sky>star', emitterId: starId,
      centreM: [0, 0, starDistM], radiusM: 0, irradianceWm2: starIrrad,
    });
    scene.addLamp({ address: 'sky>star', emitterId: starId, direction: [0, 0, 1], irradianceWm2: starIrrad });
    if (withDuplicateFlameLamp) {
      scene.add({
        kind: 'point', address: 'camp>flame', emitterId: flameId,
        centreM: [0, 0, 4.5], radiusM: 0, irradianceWm2: [50, 20, 4],
      });
      scene.addLamp({ address: 'camp>flame', emitterId: flameId, positionM: [0, 0, 4.5], powerW: [1e4, 4e3, 8e2] });
    }
    return scene;
  };

  const clean = runGpuPicture(build(false));
  const withDup = runGpuPicture(build(true));
  const ref = traceReference(build(true));

  const center = 4 * view.width + 4;
  const offCenter = 4 * view.width + 1;
  const sr = pixelSr(view, 4, 4);
  const phaseFwd = phaseCs(1, asymmetryG);

  for (let c = 0; c < 3; c++) {
    expect(withDup.radianceWm2Sr[3 * center + c]!).toBe(clean.radianceWm2Sr[3 * center + c]!);
    expect(Math.abs(withDup.radianceWm2Sr[3 * center + c]! / ref.radianceWm2Sr[3 * center + c]! - 1)).toBeLessThan(POINT_SHARE);
    const j = flameEmit[c]! + flameScatPerM[c]! * starIrrad[c]! * phaseFwd;
    const tau = flameExt[c]! * lengthM;
    const trans = Math.exp(-tau);
    const expected = j * (1 - trans) / flameExt[c]! + trans * (starIrrad[c]! / sr);
    expect(Math.abs(withDup.radianceWm2Sr[3 * center + c]! / expected - 1)).toBeLessThan(POINT_SHARE);
    expect(withDup.transmission[3 * center + c]!).toBeCloseTo(trans, 5);
    expect(withDup.radianceWm2Sr[3 * center + c]!).toBeGreaterThan(withDup.radianceWm2Sr[3 * offCenter + c]!);
  }
});

it('costs zero tile entries and zero ray samples for off-screen and occluded givers', () => {
  const view = { width: 32, height: 16, focalPx: 32 };
  const scene = new LightScene(view, visibleBands, channels);
  scene.add({
    kind: 'surface', address: 'wall',
    shape: { type: 'hit', distanceM: 2, bounds: { left: 0, top: 0, right: 16, bottom: 16 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [1, 1, 1], transmission: [0, 0, 0],
  });
  scene.add({
    kind: 'volume', address: 'behind-wall',
    shape: { type: 'slab', fromM: 10, toM: 20, bounds: { left: 0, top: 0, right: 16, bottom: 16 } },
    emissionWm3Sr: [100, 100, 100], extinctionPerM: [1, 1, 1], scatteringWm3Sr: [0, 0, 0],
  });
  scene.add({
    kind: 'point', address: 'off-screen-star',
    centreM: [1e5, 0, 100], radiusM: 0, irradianceWm2: [1e9, 1e9, 1e9],
  });
  scene.add({
    kind: 'volume', address: 'behind-eye',
    shape: { type: 'sphere', centreM: [0, 0, -50], radiusM: 5 },
    emissionWm3Sr: [10, 10, 10], extinctionPerM: [1, 1, 1], scatteringWm3Sr: [0, 0, 0],
  });

  const packed = valueOf(packLightScene(scene, undefined, 128 << 20));
  expect(packed.primitiveCount).toBe(2);
  expect(packed.tileData[6]).toBe(0);
  expect(packed.tileData[7]).toBe(0);

  const gpu = runGpuPicture(scene);
  expect(gpu.samples[0]).toBe(1);
  expect(gpu.radianceWm2Sr[0]).toBe(1);
  expect(gpu.samples[16]).toBe(0);
  expect(gpu.radianceWm2Sr[3 * 16]).toBe(0);
});

it('meters wide dynamic range and develops screen pixels and sample counts on GPU', () => {
  const view = { width: 4, height: 1, focalPx: 4 };
  const scene = new LightScene(view, visibleBands, channels);
  scene.add({ kind: 'surface', address: 'dim', shape: { type: 'hit', distanceM: 2, bounds: { left: 1, top: 0, right: 2, bottom: 1 } },
    emittedWm2Sr: [1e-18, 1e-18, 1e-18], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
  scene.add({ kind: 'surface', address: 'mid', shape: { type: 'hit', distanceM: 2, bounds: { left: 2, top: 0, right: 3, bottom: 1 } },
    emittedWm2Sr: [1e-17, 1e-17, 1e-17], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
  scene.add({ kind: 'surface', address: 'bright', shape: { type: 'hit', distanceM: 2, bounds: { left: 3, top: 0, right: 4, bottom: 1 } },
    emittedWm2Sr: [1e-16, 1e-16, 1e-16], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });

  const ref = traceReference(scene);
  const cpuMeter = meterRadiance(ref, 1);
  const gpu = runGpuPicture(scene, { exposure: { gain: 1 } });
  expect(gpu.litPixels).toBe(3);
  expect(gpu.totalSamples).toBe(3);
  expect(gpu.maxSamples).toBe(1);
  expect(Math.abs(Math.log2(gpu.referenceWm2Sr / cpuMeter.referenceWm2Sr!))).toBeLessThan(1.0);
  expect(gpu.rgba[0]).toBe(0);
  expect(gpu.rgba[12]!).toBeGreaterThan(gpu.rgba[8]!);
  expect(gpu.rgba[8]!).toBeGreaterThan(gpu.rgba[4]!);

  const fixed = runGpuPicture(scene, { exposure: { gain: 1, referenceWm2Sr: cpuMeter.referenceWm2Sr } });
  const cpuFixed = valueOf(record(ref, neutral, { gain: 1, referenceWm2Sr: cpuMeter.referenceWm2Sr }));
  for (let i = 0; i < fixed.rgba.length; i++) {
    expect(Math.abs(fixed.rgba[i]! - cpuFixed.rgba[i]!)).toBeLessThanOrEqual(1);
  }

  const samplesView = runGpuPicture(scene, { mode: 'samples' });
  expect(samplesView.rgba[0]).toBe(0);
  expect(samplesView.rgba[4]).toBe(255);
});

it('keeps spheres, multi-pixel discs and point lamps overflow-free at galactic distances', () => {
  const view = { width: 5, height: 5, focalPx: 20 };
  const scene = new LightScene(view, visibleBands, channels);
  const distM = 3e20;
  const radiusM = 3e19;
  scene.add({
    kind: 'volume', address: 'far-cloud',
    shape: { type: 'sphere', centreM: [0, 0, distM], radiusM },
    emissionWm3Sr: [1e-24, 2e-24, 3e-24],
    extinctionPerM: [1e-21, 1e-21, 1e-21],
    scatteringWm3Sr: [0, 0, 0],
    scatteringPerM: [5e-22, 5e-22, 5e-22],
    asymmetryG: 0.3,
  });
  scene.add({
    kind: 'point', address: 'far-hii',
    centreM: [0, 0, distM * 1.2], radiusM: radiusM * 0.8,
    irradianceWm2: [1e-6, 2e-6, 3e-6], transparent: true,
  });
  scene.addLamp({
    address: 'far-core', positionM: [radiusM * 2, 0, distM], powerW: [1e36, 1e36, 1e36],
  });

  const cpu = traceReference(scene);
  const gpu = runGpuPicture(scene);
  const center = 2 * 5 + 2;
  expect(gpu.samples[center]).toBe(cpu.samples[center]);
  expect(gpu.radianceWm2Sr[3 * center]!).toBeGreaterThan(0);
  for (let i = 0; i < cpu.samples.length; i++) {
    expect(gpu.samples[i]).toBe(cpu.samples[i]);
    for (let c = 0; c < 3; c++) {
      const expected = cpu.radianceWm2Sr[3 * i + c]!;
      const actual = gpu.radianceWm2Sr[3 * i + c]!;
      if (expected > 1e-24) expect(actual / expected).toBeCloseTo(1, 4);
      else expect(actual).toBeCloseTo(expected, 12);
    }
  }
});
