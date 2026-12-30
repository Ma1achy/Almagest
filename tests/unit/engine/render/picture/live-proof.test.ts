import { expect, it } from 'vitest';
import { each } from '../../../../../src/core/math/geometry/components';
import { across, cross, len, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { parsecM } from '../../../../../src/core/physics/constants';
import { makeDefaultDebugConfig } from '../../../../../src/engine/render/camera/defaults';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatStars } from '../../../../../src/engine/render/debug-picture/stars';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf, inWatts, powerW } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { GalaxyColours } from '../../../../../src/engine/render/volume/galaxies/part-colour';
import { observed } from '../volume/galaxies/run';
import { galaxyScene } from '../../../../../src/engine/render/picture/galaxy';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import { pixelSr } from '../../../../../src/engine/render/picture/target';
import { litBrick } from '../../../../../src/engine/render/volume/clouds/samples';
import { gasDiscsOf } from '../../../../../src/engine/render/volume/light/galaxy-midplanes';
import volume from '../../../../../src/engine/render/volume/plug';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { FlatTree } from '../../../../../src/engine/render/volume/tree/content';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import type { LightOf } from '../../../../../src/makers/shared/light/gives';
import type { WithDaylight } from '../../../../../src/makers/shared/light/sources/daylight';
import { dirAsked } from '../../../../../src/search/place-asked';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { runGpuPicture } from './wgsl-run';

const channels = valueOf(channelsOf(visibleBands));

it('proves seed 1 galaxy outside with dark lanes, inside, and nebula in WGSL matching CPU and light.gives', async () => {
  const address = '10/273/448/247/0', moment = 0n;
  const universe = { seed: 1, how: NONE }, faces = facesFor(plugs, universe);
  const gas = plugs.find(p => p.id === 'nebulae')!;
  const laws = valueOf(await atPlace(faces(gas), 'galaxy', { address, moment }));
  const data = { structureCtx: laws.structure };
  const frame = sceneFrame(data.structureCtx.units.kpcPerUnit);
  const tree = new FlatTree(frame, data, gasDiscsOf(data));
  const frames = { scene: frame, known: [frame] };
  let wake!: () => void;
  const ready = new Promise<void>(resolve => { wake = resolve; });
  const world = await volume.world.open({ ...universe, take: faces(volume), wake, cause: () => 0 });

  const renderPose = (flyPos: Vector3, budget: number) => {
    const camera = { ...defaultCamera(8, 8), mode: 'fly' as const, flyPos, flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: 60 };
    const request: BareRequest = {
      address, time: moment, camera, frames, pictureBands: visibleBands, viewChanged: true,
      debug: { ...makeDefaultDebugConfig(), system: 'interstellar/light' },
    };
    world.begin!(request);
    const levels = world.levels({ request, camera, bodies: null });
    const radiusM = 6 * frame.unitPc * parsecM;
    const home = {
      address, camera, radiusM, distanceM: len(flyPos) * frame.unitPc * parsecM,
      galaxy: { address, frame, radiusM, stars: { tree } as FlatStars },
    };
    const flatScene = new FlatScene();
    const reading = makeFrame({
      roots: ['homes'],
      levels: {
        ...levels,
        homes: {
          here: () => [home],
          size: () => ({ radiusM, distanceM: home.distanceM, errorM: 0 }),
          attached: () => world.roots,
          children: () => [],
          flat() {},
        },
      },
    }, request, { errorPx: 1, budget }, flatScene, true);
    expect([...reading.faults, ...world.faults!]).toEqual([]);
    const view = new FlatView();
    view.update(camera, frames, flatScene.spaces);
    const spaces: LuminousSpace[] = flatScene.spaces;
    const index = spaces.findIndex(space => space.light);
    if (index < 0) return;
    const light = spaces[index]!.light!;
    const scene = new LightScene({ width: camera.width, height: camera.height, focalPx: reading.eye.focalPx }, visibleBands, channels);
    const inventory = valueOf(galaxyScene(scene, light, frame.unitPc, index, [0, 0, 0], { observed: { revision: 0, bands: observed }, colours: new GalaxyColours(), shelf: flatScene.volumes }));
    const gpu = runGpuPicture(scene, { view });
    const cpu = traceReference(scene, view);
    return { inventory, light, gpu, cpu };
  };

  expect(renderPose([0, 0, 6], 64)).toBeUndefined();
  await ready;

  const outside = renderPose([0, 0, 6], 64)!;
  const inside = renderPose([0.1, 0, 0], 64)!;
  const nebula = outside.light.regions.find(child => child.address.endsWith('>hii-region'))!;
  const near = scale(nebula.atPc, 1 / frame.unitPc);
  near[2] += 2 * nebula.radiusPc / frame.unitPc;
  const close = renderPose(near, 64)!;

  expect(inside.inventory.watts).toEqual(outside.inventory.watts);
  expect(outside.gpu.radianceWm2Sr).not.toEqual(inside.gpu.radianceWm2Sr);
  expect(close.gpu.radianceWm2Sr).not.toEqual(inside.gpu.radianceWm2Sr);

  for (const [name, shot] of [['outside', outside], ['inside', inside], ['close', close]] as const) {
    for (let c = 0; c < 3; c++) {
      expect((shot.inventory.diffuseW[c]! + shot.inventory.regionsW[c]!) / shot.inventory.watts[c]!).toBeCloseTo(1, 12);
    }
    expect(shot.gpu.litPixels).toBeGreaterThan(0);
    expect(shot.gpu.totalSamples).toBeGreaterThan(shot.gpu.litPixels);
    expect(shot.gpu.referenceWm2Sr).toBeGreaterThan(0);
    expect(shot.gpu.rgba.some((v, idx) => idx % 4 !== 3 && v > 0)).toBe(true);
    for (let i = 0; i < shot.cpu.samples.length; i++) {
      for (let c = 0; c < 3; c++) {
        const expected = shot.cpu.radianceWm2Sr[3 * i + c]!;
        const actual = shot.gpu.radianceWm2Sr[3 * i + c]!;
        if (expected > 1e-24) expect(actual / expected, `${name} px ${i} ch ${c}`).toBeCloseTo(1, 4);
        else expect(actual, `${name} px ${i} ch ${c}`).toBeCloseTo(expected, 12);
        expect(shot.gpu.transmission[3 * i + c], `${name} px ${i} tr ${c}`).toBeCloseTo(shot.cpu.transmission[3 * i + c]!, 4);
      }
      const cpuSamples = shot.cpu.samples[i]!, gpuSamples = shot.gpu.samples[i]!;
      const saved = shot.gpu.packed.coalescedSaved[i]!;
      expect(gpuSamples, `${name} px ${i} samples upper`).toBeLessThanOrEqual(cpuSamples - saved);
      if (saved === 0) {
        expect(cpuSamples - gpuSamples, `${name} px ${i} samples ties`).toBeLessThanOrEqual(Math.floor(cpuSamples / 100));
      } else {
        expect(gpuSamples, `${name} px ${i} coalesced lower`).toBeGreaterThan(0);
      }
    }
  }
}, 120000);

it('proves a seeded planet with air before it and dusk ground with water in WGSL', async () => {
  const address = '10/273/448/247/0>11/0/0/0/39>A1';
  const asked = { address, moment: steps(1748739) };
  const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'surface')!);
  const light: LightOf & WithDaylight = valueOf(await atPlace(take, 'light', asked));
  const sky = valueOf(light.daylight!(visibleBands));
  const lamp = sky.lamps[0]!;
  const radiusM = sky.radiusM;
  const scaleM = sky.scaleM;
  const verticalOffset = lamp.air.length - 8;
  const verticalTrans: [number, number, number] = [lamp.air[verticalOffset]!, lamp.air[verticalOffset + 1]!, lamp.air[verticalOffset + 2]!];
  const verticalScat: [number, number, number] = [lamp.air[verticalOffset + 4]!, lamp.air[verticalOffset + 5]!, lamp.air[verticalOffset + 6]!];
  const sunFluxWm2 = inWatts(channels, lamp.fluxNmgy);
  const g = lamp.air[3]!;

  const orbitView = { width: 9, height: 1, focalPx: Math.max(12, 0.28 * radiusM / scaleM) };
  const orbitScene = new LightScene(orbitView, visibleBands, channels);
  const planetDistM = radiusM * 1.5;
  const planetCentre: Vector3 = [-radiusM, 0, planetDistM];
  const sunDir = unit([0.6, 0.2, -0.77]);
  orbitScene.add({
    kind: 'surface', address,
    shape: { type: 'sphere', centreM: planetCentre, radiusM, sunDir, albedoScale: 0.25 / Math.PI },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: sunFluxWm2, transmission: [0, 0, 0],
  });
  orbitScene.add({
    kind: 'atmosphere', address: address + '>air',
    centreM: planetCentre, radiusM, scaleM,
    sunDir, sunFluxWm2, verticalTransmission: verticalTrans, verticalScatter: verticalScat, asymmetryG: g,
  });
  const starDistM = planetDistM * 10;
  const starIrrad: [number, number, number] = [1e-4, 1e-4, 1e-4];
  orbitScene.add({
    kind: 'point', address: 'bg-star-limb',
    centreM: [(1 / orbitView.focalPx) * starDistM, 0, starDistM], radiusM: 0, irradianceWm2: starIrrad,
  });
  orbitScene.add({
    kind: 'point', address: 'bg-star-clear',
    centreM: [(4 / orbitView.focalPx) * starDistM, 0, starDistM], radiusM: 0, irradianceWm2: starIrrad,
  });

  const orbitGpu = runGpuPicture(orbitScene, { tilePx: 8 });
  const orbitCpu = traceReference(orbitScene);
  expect(orbitGpu.transmission[0]).toBe(0);
  expect(orbitGpu.radianceWm2Sr[0]!).toBeGreaterThan(0);
  expect(orbitGpu.transmission[3 * 5]!).toBeGreaterThan(0);
  expect(orbitGpu.transmission[3 * 5]!).toBeLessThan(1);
  expect(orbitGpu.transmission[3 * 8]).toBe(1);
  expect(orbitGpu.radianceWm2Sr[3 * 8]!).toBeGreaterThan(0);
  for (let i = 0; i < orbitCpu.samples.length; i++) {
    for (let c = 0; c < 3; c++) {
      const expected = orbitCpu.radianceWm2Sr[3 * i + c]!;
      const actual = orbitGpu.radianceWm2Sr[3 * i + c]!;
      if (expected > 1e-18) expect(actual / expected).toBeCloseTo(1, 3);
      else expect(actual).toBeCloseTo(expected, 10);
    }
  }

  const direction: [number, number, number] = [-0.131944557565111, 0.243903639879515, 0.960781790097248];
  const distanceM = 1000;
  const beam = valueOf(light.incident({ direction, cellM: 1, eyeM: scale(direction, radiusM + distanceM) }, visibleBands));
  const path = beam.path!;
  const duskView = { width: 4, height: 1, focalPx: 4 };
  const duskScene = new LightScene(duskView, visibleBands, channels);
  const groundReflWm2Sr = inWatts(channels, each(c => (beam.directNmgy[c]! * (1 - beam.shadow) * 0.2 + beam.skyNmgy[c]!) * 0.2 / Math.PI));
  const seabedReflWm2Sr = scale(groundReflWm2Sr, 0.5);
  const pathScat = inWatts(channels, path.scatteredNmgySr);
  const pathExt: [number, number, number] = each(c => -Math.log(Math.max(Number.MIN_VALUE, path.transmission[c]!)) / distanceM);
  const pathJ: [number, number, number] = each(c => pathScat[c]! * (pathExt[c]! ? pathExt[c]! / (1 - path.transmission[c]!) : 1 / distanceM));

  duskScene.add({
    kind: 'volume', address: address + '>dusk-air',
    shape: { type: 'slab', fromM: 0, toM: distanceM, bounds: { left: 0, top: 0, right: 2, bottom: 1 } },
    emissionWm3Sr: [0, 0, 0], scatteringWm3Sr: pathJ, extinctionPerM: pathExt,
  });
  duskScene.add({
    kind: 'surface', address: address + '>dusk-ground',
    shape: { type: 'hit', distanceM, bounds: { left: 0, top: 0, right: 1, bottom: 1 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: groundReflWm2Sr, transmission: [0, 0, 0],
  });
  duskScene.add({
    kind: 'surface', address: address + '>dusk-water',
    shape: { type: 'hit', distanceM, bounds: { left: 1, top: 0, right: 2, bottom: 1 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: scale(groundReflWm2Sr, 0.1), transmission: [0.2, 0.5, 0.6],
  });
  duskScene.add({
    kind: 'surface', address: address + '>dusk-seabed',
    shape: { type: 'hit', distanceM: distanceM + 2, bounds: { left: 1, top: 0, right: 2, bottom: 1 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: seabedReflWm2Sr, transmission: [0, 0, 0],
  });

  const duskGpu = runGpuPicture(duskScene);
  const duskCpu = traceReference(duskScene);
  for (let i = 0; i < 2; i++) {
    for (let c = 0; c < 3; c++) {
      expect(duskGpu.radianceWm2Sr[3 * i + c]! / duskCpu.radianceWm2Sr[3 * i + c]!).toBeCloseTo(1, 4);
    }
  }
  expect(duskGpu.radianceWm2Sr[3]!).toBeGreaterThan(0);
  expect(duskGpu.radianceWm2Sr[0]!).toBeGreaterThan(0);
  expect(duskGpu.samples[0]).toBe(2);
  expect(duskGpu.samples[1]).toBe(3);
}, 120000);

it('proves a real seeded Fenoel cloud brick and a real dated star as point and disc in WGSL', async () => {
  const starAddress = '10/297/449/222/0>14/11264/0/0/1>A';
  const starTake = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'light')!);
  const starLight = valueOf(await atPlace(starTake, 'light', { address: starAddress, moment: 0n }));
  const { radius: starRadiusM } = valueOf(await atPlace(starTake, 'ages', { address: starAddress, moment: 0n })).body!;
  const starWatts = valueOf(powerW(starLight, channels));
  const starDistM = starRadiusM * 100;
  const starIrrad = scale(starWatts, 1 / (4 * Math.PI * starDistM ** 2));

  for (const focalPx of [10, 600]) {
    const view = { width: 17, height: 17, focalPx };
    const scene = new LightScene(view, visibleBands, channels);
    scene.add({ kind: 'point', address: starAddress, centreM: [0, 0, starDistM], radiusM: starRadiusM, irradianceWm2: starIrrad });
    const gpu = runGpuPicture(scene);
    const lit = gpu.samples.filter(n => n > 0).length;
    if (focalPx === 10) expect(lit).toBe(1);
    else expect(lit).toBeGreaterThan(100);
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = 0; i < gpu.samples.length; i++) sum += gpu.radianceWm2Sr[3 * i + c]! * pixelSr(view, i % 17, Math.floor(i / 17));
      expect(sum / starIrrad[c]!).toBeCloseTo(1, 4);
    }
  }

  const cloudAddress = '10/263/248/270/0>0/0/0/0/24222>C5';
  const cloudTake = facesFor(plugs, { seed: 11, how: NONE })(plugs.find(p => p.id === 'cloud-volumes')!);
  const clouds = valueOf(await atPlace(cloudTake, 'clouds', { address: cloudAddress, moment: steps(67590) }));
  const column = valueOf(clouds.column({ direction: [...valueOf(dirAsked(['-19.16', '-16']))], cellM: 32 }));
  const { up, surfaceM, topM } = column;
  const eye = scale(up, surfaceM + 2 * topM);
  const least = each(i => up[i]! * (surfaceM + topM / 2) - topM);
  const brick = valueOf(litBrick(column, least, 2 * topM, eye, visibleBands, 0, 4));
  const right = across(up), down = cross(right, up);
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set([...eye, 2 / 3, 0, 0, 0, -2 / 1, ...right, 32, ...down, 1, ...up, 0, 0, 0, 0, 0]);
  const cloudScene = new LightScene({ width: 3, height: 1, focalPx: 32 }, visibleBands, channels);
  cloudScene.add({ kind: 'cloud', address: cloudAddress, frame: 0, brick });
  cloudScene.add({
    kind: 'surface', address: 'foreground',
    shape: { type: 'hit', distanceM: 1, bounds: { left: 0, top: 0, right: 1, bottom: 1 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [1, 2, 3], transmission: [0, 0, 0],
  });
  const cloudGpu = runGpuPicture(cloudScene, { view });
  expect(cloudGpu.samples[0]).toBe(1);
  expect(cloudGpu.radianceWm2Sr[0]).toBe(1);
  expect(cloudGpu.samples[1]).toBeGreaterThan(1);
  expect(cloudGpu.transmission[3]!).toBeLessThan(1);
  expect(cloudGpu.radianceWm2Sr[3]!).toBeGreaterThan(0);
}, 120000);
