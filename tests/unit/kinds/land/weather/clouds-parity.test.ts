import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { add, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { eastNorth } from '../../../../../src/core/physics/frames/stand';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { volumeTiles, type VolumeSpace } from '../../../../../src/engine/render/volume/march';
import { cloudBoxBounds, packCloudVolume } from './laid-clouds';
import { cloudMarchCode } from '../../../../../src/engine/render/volume/clouds/volume';
import { packAirWithCore } from '../../../../../src/kinds/land/weather/air-pack';
import type { Core } from '../../../../../src/kinds/land/weather/core';
import { able as hasNative, drawNative } from '../../../helpers/native';
import { loadWasm } from '../../../helpers/wasm';
import { valueOf } from '../../../names/value';

interface ParityWasm extends Core {
  relief_set(cx: number, cy: number, cz: number, half: number, nx: number, datum: number, carve: number): number;
  relief_cast(sx: number, sy: number, sz: number): number;
  relief_data(which: number): number;
  fog_solve(cell: number, clock: number, sx: number, sy: number, sz: number): number;
  fog_data(which: number): number;
}

const wasmUrl = new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url);
const frame = childFrame(universeFrame(), { id: 'parity-strip', kind: 'body', unitPc: PC_PER_KM / 1000 });
const surfaceM = 6_371_000;
const up: Vector3 = [0, 0, 1];
const [east, north] = eastNorth(up);
const inWorld = ([e, n, u]: Vector3): Vector3 => add(add(scale(east, e), scale(north, n)), scale(up, u));
const dummy = new Uint32Array(1);

function earthProfile() {
  const raw = readFileSync(new URL('../../../../fixtures/weather/whole-earth-air.bin', import.meta.url));
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
}

const stripProbeCode = cloudMarchCode() + `
@group(0) @binding(14) var<storage, read> stripRays: array<vec4f>;
@group(0) @binding(17) var<storage, read_write> stripOut: array<vec4f>;
@compute @workgroup_size(1) fn traceStrip(@builtin(global_invocation_id) gid: vec3u) {
  let q = stripRays[gid.y];
  let r = marchVolumeSpectral(0u, normalize(q.xyz), q.w, 0.5, 1e30);
  stripOut[gid.y] = vec4f(r.light, r.transmission.y);
}`;

it('solves deterministic carved valley relief and cold-air drainage fog in weather.wasm', () => {
  const core = loadWasm<ParityWasm>(wasmUrl);
  const put = (arr: Float32Array) => {
    const ptr = core.room(arr.length);
    new Float32Array(core.memory.buffer, ptr, arr.length).set(arr);
  };
  const readOut = () => new Float32Array(core.memory.buffer, core.at(), core.size()).slice();

  const lw = 32;
  const land = new Float32Array((lw * lw / 2) * 6);
  for (let y = 0; y < lw / 2; y++) for (let x = 0; x < lw; x++) {
    const o = (y * lw + x) * 6;
    land[o] = Math.hypot(x - 10, y - 8) < 4 ? 600 : -3000;
    land[o + 3] = 1;
  }
  put(land);
  core.begin(0, lw, 1, 1);
  for (let k = 0; k < 5000 && core.run(20) < 1; k++) {}
  const state = readOut();
  const all = new Float32Array(state.length + land.length);
  all.set(state);
  all.set(land, state.length);
  put(all);
  expect(core.sky(0, lw, 64, 48)).toBe(0);

  const nx = 32;
  const patch = new Float32Array(nx * nx);
  for (let j = 0; j < nx; j++) {
    const y = (j + 0.5) / nx - 0.5;
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) / nx - 0.5;
      const r1 = (x + 0.25) / 0.16;
      const r2 = (x - 0.28) / 0.18;
      const ridge = 1.6 * Math.exp(-r1 * r1) + 1.4 * Math.exp(-r2 * r2);
      const valley = 0.25 + 0.5 * Math.abs(y);
      patch[j * nx + i] = ridge + valley;
    }
  }
  put(patch);
  expect(core.relief_set(0, 0, 1, 12, nx, 0, 1)).toBe(0);
  const hiKm = readOut()[0]!;
  expect(hiKm).toBeGreaterThan(1.5);
  expect(core.relief_cast(0.4, 0.2, 0.89)).toBe(0);

  // source: planet-clouds fog.rs Law fields [night, day, sea, u, v, cold, steam, make, k, eat, run].
  put(new Float32Array([8, -1, 0, 0, 0, 5, 0, 10, 30, 0, 0]));
  expect(core.fog_solve(1, 0, 0.4, 0.2, 0.89)).toBe(0);
  const info = readOut();
  expect(Math.round(info[0]!)).toBe(nx);
  core.fog_data(0);
  const fog = readOut();
  let valleySum = 0;
  let ridgeSum = 0;
  let valleyCount = 0;
  let ridgeCount = 0;
  for (let j = 0; j < nx; j++) {
    for (let i = 0; i < nx; i++) {
      const dep = fog[(j * nx + i) * 5]!;
      expect(Number.isFinite(dep)).toBe(true);
      expect(dep).toBeGreaterThanOrEqual(0);
      if (i >= 13 && i <= 18 && j >= 10 && j <= 21) { valleySum += dep; valleyCount++; }
      if (i >= 6 && i <= 9 && j >= 10 && j <= 21) { ridgeSum += dep; ridgeCount++; }
    }
  }
  expect(valleySum / valleyCount).toBeGreaterThan(0.05);
  expect(valleySum / valleyCount).toBeGreaterThan((ridgeSum / ridgeCount) * 3);
});

it('holds a 64-pixel horizon-to-zenith strip through shipped cloudMarchCode and couples ground albedo to cloud bases', () => {
  if (!hasNative) return;
  const baseProfile = earthProfile();
  const sunDir = unit([Math.cos(36 * Math.PI / 180), 0.15, Math.sin(36 * Math.PI / 180)]);
  const lamp = { id: 'sun', radiusRad: baseProfile[8]!, eastNorthUp: sunDir, fluxWm2Um: [...baseProfile.slice(26, 30)], reflected: false };

  const traceStrip = (albedoOverride?: [number, number, number, number]) => {
    const profile = baseProfile.slice();
    if (albedoOverride) {
      const nl = new Uint32Array(profile.buffer, profile.byteOffset, 1)[0]!;
      for (let b = 0; b < nl; b++) profile[10 + 2 * nl + b] = albedoOverride[b % 4]!;
    }
    const core = loadWasm<ParityWasm>(wasmUrl);
    const airData = valueOf(packAirWithCore(core, { opticalProfile: profile, lamps: [lamp], includeRain: false }));
    const box = cloudBoxBounds(east, north, up, surfaceM, 0, 0, 28000, 28000, 0, 16000);
    const vol = packCloudVolume({
      east, north, up, surfaceM,
      leastM: box.leastM, sizeM: box.sizeM,
      freezeM: 4200, glaciationM: 7600, minStepM: 45, maxSteps: 260,
      clusters: [{ centerEastM: 0, centerNorthM: 9000, centerHeightM: 2800, boundRadiusM: 2200, puffFirst: 0, puffCount: 1, carveScaleM: 42, flags: 0 }],
      puffs: [{ eastM: 0, northM: 9000, heightM: 2800, radiusM: 1200, squash: 0.9, dry: 0, baseM: 1400, extScale: 1 }],
      sheets: [
        {
          kind: 0, baseM: 1300, topM: 2100, extPerM: 0.024, cover: 0.72,
          cellWidthM: 3600, lumpiness: 0.55, rolls: 0.3, iceShare: 0, holes: 0.3,
          dirSin: 0.85, dirCos: 0.52, seed: 19,
        },
        {
          kind: 1, baseM: 9200, topM: 10200, extPerM: 0.0014, cover: 0.65,
          cellWidthM: 4200, threads: 0.6, fallDepthM: 500, iceShare: 1,
          dirSin: 0.7, dirCos: 0.71, trailEastM: 320, trailNorthM: 180, seed: 31,
        },
      ],
      lamps: [{ direction: inWorld(sunDir), angularRadiusRad: lamp.radiusRad, fluxNmgy: [1, 1, 1], kind: 0 }],
      airData, seaSurface: true, sunDisc: true,
    });
    const eyeM: Vector3 = [0, 0, surfaceM + 400];
    const view = new FlatView();
    view.rows.next();
    view.rows.floats.set([...eyeM, 2 / 64, 0, 0, 0, -2 / 64, 1, 0, 0, 64, 0, 1, 0, 1, 0, -1, 0, 0]);
    const tiled = valueOf(volumeTiles([{ cell: [0, 0, 0], frame, volumes: [vol] } as VolumeSpace], view, 64, 64, 1, 64, 32e6));
    const n = 64;
    const rays = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const elDeg = -5 + (85 * i) / (n - 1);
      const el = (elDeg * Math.PI) / 180;
      rays.set([...inWorld([0, Math.cos(el), Math.sin(el)]), 0.0015], i * 4);
    }
    return drawNative(stripProbeCode, [
      dummy, dummy, dummy, dummy,
      tiled.data[0]!, tiled.data[1]!, tiled.data[2]!, tiled.data[3]!, tiled.data[4]!,
      tiled.extras[0]!, tiled.extras[1]!, tiled.extras[2]!, tiled.extras[3]!, tiled.extras[4]!,
      rays, dummy, tiled.airData, new Float32Array(n * 4),
    ], [1, n], 2);
  };

  const dark = traceStrip();
  const darkRepeat = traceStrip();
  const snow = traceStrip([0.82, 0.82, 0.82, 0.82]);
  const lum = (buf: Float32Array, idx: number) =>
    0.2126 * buf[idx * 4]! + 0.7152 * buf[idx * 4 + 1]! + 0.0722 * buf[idx * 4 + 2]!;

  expect(Array.from(dark)).toEqual(Array.from(darkRepeat));
  let maxCloudY = 0;
  let minSkyY = Infinity;
  let clearestIdx = 63;
  for (let i = 0; i < 64; i++) {
    const y = lum(dark, i);
    expect(Number.isFinite(y)).toBe(true);
    expect(y).toBeGreaterThan(100);
    if (i >= 10 && i <= 42) maxCloudY = Math.max(maxCloudY, y);
    if (i >= 45 && y < minSkyY) { minSkyY = y; clearestIdx = i; }
  }
  let cloudBaseDark = 0;
  let cloudBaseSnow = 0;
  for (let i = 10; i < 42; i++) {
    cloudBaseDark += lum(dark, i);
    cloudBaseSnow += lum(snow, i);
  }
  expect(cloudBaseSnow).toBeGreaterThan(cloudBaseDark * 1.12);
  expect(dark[clearestIdx * 4 + 2]!).toBeGreaterThan(dark[clearestIdx * 4]! * 0.85);
  expect(maxCloudY).toBeGreaterThan(lum(dark, 0) * 1.5);
  expect(lum(dark, 4)).toBeGreaterThan(lum(dark, 0) * 1.3);
}, 120000);
