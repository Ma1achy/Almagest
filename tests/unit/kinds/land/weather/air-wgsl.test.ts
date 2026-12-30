import { scheduler } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { packCloudVolume } from '../../../../../src/engine/render/volume/clouds/records';
import type { VolumeBoundRecord } from '../../../../../src/engine/render/volume/march/layout';
import { airHost, type AirSpace } from '../../../../../src/engine/render/volume/air/part';
import { airHead, airExtentKm } from '../../../../../src/engine/render/volume/air/record';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { childFrame, universeFrame, PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import planetAir from '../../../../../src/kinds/land/planet/living/air/plug';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { vacuumView } from '../../../../../src/engine/render/volume/air/vacuum';
import { valueOf } from '../../../names/value';
import { airDepth } from './air-depth';
import { drawAirRaysWgsl } from './native-air';

function oldEarthAir(): Float32Array {
  const bytes = readFileSync(new URL('../../../../fixtures/weather/whole-earth-air.bin', import.meta.url));
  const raw = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const [bands, heights, angles, scatter, absorb, levels] = new Uint32Array(bytes.buffer, bytes.byteOffset, 6);
  const out = [...raw.slice(0, 10)];
  let offset = out.length;
  const copy = (n: number, count = n, scale = 1) => {
    out.push(...raw.slice(offset, offset + count).map(v => v * scale));
    offset += n;
  };
  const vector = () => copy(bands!, 4);
  for (let i = 0; i < 4; i++) vector();
  copy(heights! + levels!);
  copy(3 * bands!, 12, bands! / 4);
  for (let i = 0; i < absorb!; i++) { copy(heights!); vector(); }
  for (let i = 0; i < scatter!; i++) {
    copy(heights!);
    for (let j = 0; j < angles! + 2; j++) vector();
  }
  const data = Float32Array.from(out);
  new Uint32Array(data.buffer)[0] = 4;
  return data;
}

function maxRelativeError(a: Float32Array, b: Float32Array, floor = 1e-4): number {
  let worst = 0;
  for (let i = 0; i < a.length; i++) {
    const denom = Math.max(Math.abs(a[i]!), Math.abs(b[i]!), floor);
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!) / denom);
  }
  return worst;
}

const air = oldEarthAir();
air[9] = 4.8e-5;
const flux = [...air.slice(14, 18)];
const emptyCells = { width: 8, layers: 4, data: new Float32Array(64 * 17), cellM: 500, layerM: 250, sea: false, ice: false, rain: false };

const noonLamp = [{ id: 'sun', eastNorthUp: [0.3, 0.7, 0.648] as [number, number, number], radiusRad: air[8]!, fluxWm2Um: flux, reflected: false }];
const side = 16, layers = 8, plane = side * side, vol = plane * layers;

it('matches WASM through clear sky and ground', async () => {
  await scheduler.yield();
  const mod = valueOf(await transportProgram());
  const noonView = valueOf(transport(mod, air, noonLamp, emptyCells, 60, 11));
  const noonPacked = valueOf(noonView.pack!());
  expect(noonPacked.length % 4).toBe(0);
  expect(new Uint32Array(noonPacked.buffer)[airHead.float('globe', 'scatCount')]).toBe(new Uint32Array(air.buffer)[3]);
  const { picture, host } = givenAir(['noon'], noonPacked);
  const depth = airDepth(picture, host.volumeShaderParts!()[0]!);
  expect([depth[3], depth[11], depth[19]]).toEqual([100, 200, 200]);
  for (let c = 0; c < 3; c++) {
    expect(depth[c]).toBeGreaterThan(0);
    expect(depth[c]).toBeLessThan(depth[8 + c]!);
    expect(depth[4 + c]).toBeGreaterThan(depth[12 + c]!);
    expect(depth[16 + c]! / depth[8 + c]!).toBeCloseTo(1, 2);
  }
  const fogCells = new Float32Array(8 * 8 * 8);
  for (let i = 0; i < fogCells.length; i += 8) fogCells.set([0, 400, 0, 0, 400, 0, 0, 0], i);
  const surfaceM = 6371000;
  const fog = structuredClone(packCloudVolume({
    east: [1, 0, 0], north: [0, 1, 0], up: [0, 0, 1], surfaceM,
    leastM: [-500, -500, surfaceM], sizeM: [1000, 1000, 1000], minStepM: 10,
    freezeM: 3000, glaciationM: 7000, clusters: [], puffs: [], sheets: [], lamps: [],
    fog: { dimX: 8, dimY: 8, originEastM: -500, originNorthM: -500, sizeEastM: 1000, sizeNorthM: 1000,
      extPerM: 0.01, iceShare: 0, clockH: 0, windEastMS: 0, windNorthMS: 0, cells: fogCells },
  }));
  const probe = (records: VolumeBoundRecord[], depthM?: number, packed = noonPacked) => {
    const frame = givenAir(['noon'], packed, records);
    expect(frame.picture.customVolumes).toHaveLength(1);
    expect(frame.picture.customVolumes[0]!.blocks).toHaveLength(3);
    return airDepth(frame.picture, frame.host.volumeShaderParts!()[0]!, depthM);
  };
  const mist = probe([fog]);
  expect(mist[12]).toBeLessThan(depth[12]! * 0.8);
  expect(mist[8]).toBeGreaterThan(0);
  const denseCells = structuredClone(emptyCells);
  const layerSize = denseCells.width ** 2;
  denseCells.data.fill(30, layerSize, 3 * layerSize);
  const dense = valueOf(transport(mod, air, noonLamp, denseCells, 60, 11));
  const densePacked = valueOf(dense.pack!());
  const coarse = givenAir(['noon'], densePacked);
  const alone = airDepth(coarse.picture, coarse.host.volumeShaderParts!()[0]!);
  expect(alone[12]).toBeLessThan(depth[12]! * 0.5);
  const detailed = probe([fog], 200, densePacked);
  for (let i = 12; i < 15; i++) expect(detailed[i]).toBeCloseTo(mist[i]!, 5);
  const cropped = { ...fog, leastM: [-200, -500, surfaceM] as [number, number, number],
    sizeM: [400, 1000, 1000] as [number, number, number] };
  const edge = givenAir(['noon'], densePacked, [cropped]);
  const shiftsM = [-1, -0.5, -0.25, -0.125, 0, 0.125, 0.25, 0.5, 1];
  const rays = Float32Array.from([0, 0.01].flatMap(slope => [-200, 200].flatMap(x =>
    shiftsM.flatMap(dx => [x + dx - 100 * slope, slope]))));
  const live = await planetAir.picture.open();
  const parts = live.volumeShaderParts!();
  expect(parts).toHaveLength(1);
  const sweep = airDepth(edge.picture, parts[0]!, 200, rays);
  for (let start = 0; start < rays.length / 2; start += shiftsM.length) {
    for (let i = start + 1; i < start + shiftsM.length; i++) {
      for (const channel of [0, 1, 2, 4, 5, 6]) {
        const measure = (ray: number) => {
          const value = sweep[8 * ray + channel]!;
          return channel < 4 ? value : -Math.log(value);
        };
        expect(Math.abs(measure(i) / measure(i - 1) - 1), `at ${rays[2 * i]} m, slope ${rays[2 * i + 1]}, channel ${channel}`).toBeLessThan(0.02);
      }
    }
  }
  const parent = structuredClone(fog);
  const overlapping = probe([{ ...parent, sizeM: [2000, 2000, 2000] }, fog]);
  expect(overlapping).toEqual(mist);
  const puff = structuredClone(packCloudVolume({
    east: [1, 0, 0], north: [0, 1, 0], up: [0, 0, 1], surfaceM,
    leastM: [-2000, -2000, surfaceM + 500], sizeM: [4000, 4000, 4000], minStepM: 40,
    freezeM: 5000, glaciationM: 8000, sheets: [], lamps: [],
    clusters: [{ centerEastM: 0, centerNorthM: 0, centerHeightM: 2200, boundRadiusM: 1800,
      puffFirst: 0, puffCount: 1, carveScaleM: 42, flags: 0 }],
    puffs: [{ eastM: 0, northM: 0, heightM: 2200, radiusM: 1000, squash: 0.9, dry: 0, baseM: 1200, extScale: 1 }],
  }));
  const tower = probe([puff], 5000);
  expect(tower[4]).toBe(depth[4]);
  expect(tower[12]).toBeLessThan(0.05);
  expect(tower[8]).toBeGreaterThan(0);
  const noonDirs = new Float32Array([0, 0, 1, 0, 0.99, 0.14, 0.3, 0.7, 0.648, 0, 0.8, -0.6, -0.6, -0.6, 0.5]);
  const noonCpu = valueOf(noonView.rays(noonDirs, 0.001));
  const noonGpu = drawAirRaysWgsl(noonPacked, [0, 0, 0.06], noonDirs, 0.001, true, true);
  expect(maxRelativeError(noonGpu.radiance, noonCpu.radianceWm2SrUm, 0.01)).toBeLessThan(2e-3);
  const sample = Float32Array.from(Array.from({ length: 128 }, (_, i) => {
    const bearing = i * 137.5 * Math.PI / 180;
    const elevation = (1 + 88 * i / 128) * Math.PI / 180;
    return [Math.sin(bearing) * Math.cos(elevation), Math.cos(bearing) * Math.cos(elevation), Math.sin(elevation)];
  }).flat());
  const dome = drawAirRaysWgsl(noonPacked, [0, 0, 0.06], sample, 0.001);
  const reference = valueOf(noonView.rays(sample, 0.001));
  expect(maxRelativeError(dome.radiance, reference.radianceWm2SrUm, 0.01)).toBeLessThan(2e-3);
  expect(maxRelativeError(noonGpu.transmission, noonCpu.transmission!, 1e-3)).toBeLessThan(2e-3);
}, 180000);

it('matches twilight', async () => {
  await scheduler.yield();
  const mod = valueOf(await transportProgram());

  const duskEl = -4 * Math.PI / 180;
  const duskLamp = [{ id: 'sun', eastNorthUp: [0, Math.cos(duskEl), Math.sin(duskEl)] as [number, number, number], radiusRad: air[8]!, fluxWm2Um: flux, reflected: false }];
  const duskView = valueOf(transport(mod, air, duskLamp, emptyCells, 60, 11, [1e-6, 1.1e-6, 1.6e-6, 1.7e-6]));
  const duskPacked = valueOf(duskView.pack!());
  const duskDirs = new Float32Array([0, 0.998, 0.06, 0, 0.95, 0.31, 0, 0, 1, 0, -0.98, 0.2]);
  const duskCpu = valueOf(duskView.rays(duskDirs, 0.001));
  const duskGpu = drawAirRaysWgsl(duskPacked, [0, 0, 0.06], duskDirs, 0.001, true, true);
  expect(maxRelativeError(duskGpu.radiance, duskCpu.radianceWm2SrUm, 1e-4)).toBeLessThan(5e-3);
}, 180000);

it('matches orbital airglow', async () => {
  await scheduler.yield();
  const mod = valueOf(await transportProgram());

  const orbitEl = -21.5 * Math.PI / 180;
  const orbitLamp = [{ id: 'sun', eastNorthUp: [0, Math.cos(orbitEl), Math.sin(orbitEl)] as [number, number, number], radiusRad: air[8]!, fluxWm2Um: flux, reflected: false }];
  const orbitView = valueOf(transport(mod, air, orbitLamp, emptyCells, 410000, 11));
  const orbitPacked = valueOf(orbitView.pack!());
  expect(airExtentKm(orbitPacked)).toBeGreaterThan(410);
  const orbitDirs = new Float32Array([0, 0.946, -0.324, 0, 0.953, -0.303, 0, 0.968, -0.250]);
  const ring = Float32Array.from(Array.from({ length: 128 }, (_, i) => {
    const angle = i * Math.PI / 64;
    return [0.953 * Math.sin(angle), 0.953 * Math.cos(angle), -0.303];
  }).flat());
  const limb = drawAirRaysWgsl(orbitPacked, [0, 0, 410], ring, 0.0004);
  const reference = valueOf(orbitView.rays(ring, 0.0004));
  expect(maxRelativeError(limb.radiance, reference.radianceWm2SrUm, 1e-5)).toBeLessThan(2e-2);
  const orbitCpu = valueOf(orbitView.rays(orbitDirs, 0.0004));
  const orbitGpu = drawAirRaysWgsl(orbitPacked, [0, 0, 410], orbitDirs, 0.0004, true, true);
  expect(maxRelativeError(orbitGpu.radiance, orbitCpu.radianceWm2SrUm, 1e-5)).toBeLessThan(2e-2);
}, 180000);

it('matches valley fog', async () => {
  await scheduler.yield();
  const mod = valueOf(await transportProgram());

  const fogData = new Float32Array(plane + 4 * vol);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) fogData[j * side + i] = i < 5 ? 180 : 0;
  for (let k = 0; k < 2; k++) fogData.fill(4, plane + k * plane, plane + (k + 1) * plane);
  const fogView = valueOf(transport(mod, air, noonLamp, { width: side, layers, data: fogData, cellM: 300, layerM: 50, sea: false, ice: false, rain: false }, 120, 11));
  const fogPacked = valueOf(fogView.pack!());
  const fogDirs = new Float32Array([0.8, 0.5, -0.1, -0.7, 0.3, -0.05, 0, 0.9, 0.2]);
  const fogCpu = valueOf(fogView.rays(fogDirs, 0.001));
  const fogGpu = drawAirRaysWgsl(fogPacked, [0, 0, 0.12], fogDirs, 0.001, true, true);
  expect(maxRelativeError(fogGpu.radiance, fogCpu.radianceWm2SrUm, 0.05)).toBeLessThan(2e-2);
}, 180000);

it('matches ice plates', async () => {
  await scheduler.yield();
  const mod = valueOf(await transportProgram());

  const iceData = new Float32Array(plane + 4 * vol);
  iceData.fill(0.55, plane + vol + 5 * plane, plane + vol + 6 * plane);
  const haloEl = 20 * Math.PI / 180;
  const haloLamp = [{ id: 'sun', eastNorthUp: [0, Math.cos(haloEl), Math.sin(haloEl)] as [number, number, number], radiusRad: air[8]!, fluxWm2Um: flux, reflected: false }];
  const haloView = valueOf(transport(mod, air, haloLamp, { width: side, layers, data: iceData, cellM: 1500, layerM: 1500, sea: false, ice: true, pristineIce: true, rain: false }, 120, 11));
  const haloPacked = valueOf(haloView.pack!());
  const rayDir = (azDeg: number, elDeg: number): [number, number, number] => {
    const a = azDeg * Math.PI / 180, e = elDeg * Math.PI / 180;
    return [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)];
  };
  const haloDirs = new Float32Array([...rayDir(23.4, 20), ...rayDir(36, 20), ...rayDir(36, 25)]);
  const haloCpu = valueOf(haloView.rays(haloDirs, 0.001));
  const haloGpu = drawAirRaysWgsl(haloPacked, [0, 0, 0.12], haloDirs, 0.001, true, true);
  expect(maxRelativeError(haloGpu.radiance, haloCpu.radianceWm2SrUm, 0.05)).toBeLessThan(1e-2);
}, 180000);

it('matches vacuum', () => {

  const vacLamp = [{ id: 'sun', eastNorthUp: [0, 0, 1] as [number, number, number], radiusRad: 0.005, fluxWm2Um: [1000, 1200, 1100, 900], reflected: false }];
  const vacView = vacuumView(vacLamp, [0.12, 0.12, 0.12, 0.12], 1737400, 100, [0.001, 0.001, 0.001, 0.001]);
  const vacPacked = valueOf(vacView.pack!());
  const vacDirs = new Float32Array([0, 0, 1, 1, 0, 0.1, 0, 0, -1]);
  const vacCpu = valueOf(vacView.rays(vacDirs, 0.001));
  const vacGpu = drawAirRaysWgsl(vacPacked, [0, 0, 0.1], vacDirs, 0.001, true, true);
  expect(maxRelativeError(vacGpu.radiance, vacCpu.radianceWm2SrUm, 1e-4)).toBeLessThan(2e-2);
}, 180000);

it('gives multiple atmospheric globes to the shared depth sorter with independent frame and storage offsets', () => {
  const { picture, host, scene } = givenAir(['near', 'far'], new Float32Array(airHead.rows * 4));
  expect(picture.customVolumes.map(v => [v.frame, v.blocks![0]!.key])).toEqual([[0, 'near'], [1, 'far']]);
  expect(picture.customVolumes[0]!.edge).toBeCloseTo(12742000);
  expect(picture.customVolumes[0]!.hookId).toBe(host.volumeShaderParts!()[0]!.hookId);
  expect(picture.customVolumes.map(v => v.emitterId)).toEqual([0, 0]);
  expect(picture.atmospheres).toHaveLength(0);
  expect(host.draw({ scene } as FlatFrame)).toBe(false);
});

function givenAir(addresses: string[], data: Float32Array, volumes: VolumeBoundRecord[] = []) {
  const host = airHost();
  const scene = new FlatScene();
  const bands = { channels: [0.627, 0.561, 0.473].map(um => [[um, 1] as [number, number]]), z: 0 };
  const channels = valueOf(channelsOf(bands));
  const picture = new LightScene({ width: 640, height: 360, focalPx: 500 }, bands, channels);
  for (const address of addresses) {
    const frame = childFrame(universeFrame(), { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 });
    const key = scene.volumes.hold({ key: address, revision: 1, data });
    const space: AirSpace = { frame, cell: [0, 0, 0], airColumns: [{
      address, key, radiusM: 6371000, outerKm: airExtentKm(data), east: [1, 0, 0], up: [0, 0, 1],
    }] };
    scene.spaces.push(Object.assign(space, { volumes }));
  }
  valueOf(host.giveLight!({ scene } as FlatFrame, picture, channels));
  return { picture, host, scene };
}
