import { scheduler } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { drawNative } from '../../../helpers/native';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { add, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { eastNorth } from '../../../../../src/core/physics/frames/stand';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { volumeTiles, type VolumeSpace } from '../../../../../src/engine/render/volume/march';
import { cloudBoxBounds, packCloudVolume, type CloudSheetInput } from './laid-clouds';
import { cloudMarchCode, cloudSweepCode } from '../../../../../src/engine/render/volume/clouds/volume';
import { packRemnantVolume, remnantVolumeCode } from '../../../../../src/engine/render/volume/march/remnant';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { packAirTables, packAirView } from '../../../../../src/kinds/land/weather/air-pack';
import { planckXyz, RGB_XYZ } from '../../../../../src/engine/render/camera/graph/looks';
import { valueOf } from '../../../names/value';

const frame = childFrame(universeFrame(), { id: 'coupled-test', kind: 'body', unitPc: PC_PER_KM / 1000 });
const surfaceM = 6_371_000;
const up: Vector3 = [0, 0, 1];
const [east, north] = eastNorth(up);
const inWorld = ([e, n, u]: Vector3): Vector3 => add(add(scale(east, e), scale(north, n)), scale(up, u));
const atEnu = (eM: number, nM: number, hM: number): Vector3 => add(add(scale(east, eM), scale(north, nM)), scale(up, surfaceM + hM));

function earthProfile() {
  const raw = readFileSync(new URL('../../../../fixtures/weather/whole-earth-air.bin', import.meta.url));
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
}

function direction(elDeg: number, azDeg: number): Vector3 {
  const a = azDeg * Math.PI / 180;
  const e = elDeg * Math.PI / 180;
  return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
}

const nativeProbeCode = cloudMarchCode() + `
@group(0) @binding(14) var<storage, read> probeRays: array<vec4f>;
@group(0) @binding(17) var<storage, read_write> probeOut: array<vec4f>;
@compute @workgroup_size(1) fn probeMany(@builtin(global_invocation_id) id: vec3u) {
  let q = probeRays[id.x];
  let r = marchVolumeSpectral(0u, normalize(q.xyz), q.w, 0.5, 1e30);
  let base = volumeBounds[0].airOffset * 4u;
  let sun = base + airU32(base + AIR_H_OFF_SUNS);
  let card = airV4(sun + 4u);
  let white = airDaylightRgb(base, card);
  probeOut[id.x * 3u + 2u] = vec4f(white, rec709_luma(airBandsToRgb(base, card)));
  probeOut[id.x * 3u] = r.light4;
  probeOut[id.x * 3u + 1u] = vec4f(r.light, f32(r.steps));
}`;

function runProbes(
  vol: ReturnType<typeof packCloudVolume>,
  eyeM: Vector3,
  rays: readonly Vector3[],
  pixelRad = 0.0015,
) {
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set([...eyeM, 2 / 32, 0, 0, 0, -2 / 32, 1, 0, 0, 32, 0, 1, 0, 1, 0, -1, 0, 0]);
  const space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [vol] };
  const tiled = valueOf(volumeTiles([space], view, 32, 32, 1, 32, 32e6));
  if (vol.lightGrid) {
    const g = vol.lightGrid;
    const sweep = cloudSweepCode().replace(/@binding\((\d+)\)/g, (_, binding) => {
      const slot = Number(binding);
      return '@binding(' + (slot === 15 ? 12 : slot === 16 ? 11 : slot - 4) + ')';
    });
    const u = new Uint32Array(4);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < g.nz; k++) {
        u.set([0, 0, pass === 0 ? g.nz - 1 - k : k, pass]);
        const cells = tiled.data[4]!;
        const buffers = [...tiled.data, ...tiled.extras, u, tiled.airData, cells];
        cells.set(drawNative(sweep, buffers, [g.nx, g.ny], 2));
      }
    }
  }
  const rayIn = new Float32Array(rays.length * 4);
  rays.forEach((r, i) => rayIn.set([r[0], r[1], r[2], pixelRad], i * 4));
  const buffers = [...tiled.data, ...tiled.extras, rayIn, tiled.airData, new Float32Array(rays.length * 12)];
  const compact = nativeProbeCode.replace(/@binding\((\d+)\)/g, (_, binding) => {
    const slot = Number(binding);
    return '@binding(' + (slot < 15 ? slot - 4 : slot - 5) + ')';
  });
  const out = drawNative(compact, buffers, [rays.length, 1], 2);
  return rays.map((_, i) => ({
    light4: [out[i * 12]!, out[i * 12 + 1]!, out[i * 12 + 2]!, out[i * 12 + 3]!] as const,
    rgb: [out[i * 12 + 4]!, out[i * 12 + 5]!, out[i * 12 + 6]!] as const,
    steps: out[i * 12 + 7]!,
    card: out.slice(i * 12 + 8, i * 12 + 12),
  }));
}

// source: CIE 1960 UCS, nearest point on the Kim et al. Planckian locus in 100 K steps.
function temperatureK(rgb: Readonly<Vector3>) {
  const uv = ([x, y, z]: number[]) => {
    const denominator = x! + 15 * y! + 3 * z!;
    return [4 * x! / denominator, 6 * y! / denominator] as const;
  };
  const [u, v] = uv(RGB_XYZ.map(row => row.reduce((sum, weight, i) => sum + weight * rgb[i]!, 0)));
  let nearest = Infinity;
  let kelvin = 0;
  for (let k = 1700; k <= 25000; k += 100) {
    const [uk, vk] = uv(planckXyz(k));
    const distance = Math.hypot(uk - u, vk - v);
    if (distance < nearest) {
      nearest = distance;
      kelvin = k;
    }
  }
  return kelvin;
}

it('matches solved four-band clear air from ground and orbit in the coupled WGSL march', async () => {
  await scheduler.yield();
  const profile = earthProfile();
  const sunDir = direction(42, 0);
  const lamp = { id: 'sun', radiusRad: profile[8]!, eastNorthUp: sunDir, fluxWm2Um: [...profile.slice(26, 30)], reflected: false };
  const cells = { width: 4, data: new Float32Array(16 + 64 * 4), cellM: 4000, layerM: 1000, sea: true, ice: false, rain: false };
  const refView = valueOf(transport(valueOf(await transportProgram()), profile, [lamp], cells, 60, 11));

  const airData = valueOf(await packAirView(refView));
  const rays = [direction(65, 180), direction(15, 90), direction(2, 90), direction(-15, 180), up];
  const ref = valueOf(refView.rays(new Float32Array(rays.flat()), 0.0015));

  const box = cloudBoxBounds(east, north, up, surfaceM, 0, 0, 10000, 10000, 0, 16000);
  const vol = packCloudVolume({
    east, north, up, surfaceM,
    leastM: box.leastM, sizeM: box.sizeM,
    freezeM: 4000, glaciationM: 7500, minStepM: 80, maxSteps: 220,
    clusters: [], puffs: [], sheets: [],
    lamps: [{ direction: inWorld(sunDir), angularRadiusRad: lamp.radiusRad, fluxNmgy: [1, 1, 1], kind: 0 }],
    airData, seaSurface: true, sunDisc: true,
  });

  const incomplete = { ...vol, airData: airData.subarray(0, 48) };
  const space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [incomplete] };
  expect(volumeTiles([space], new FlatView(), 32, 32, 1, 32, 32e6)).toMatchObject({
    ok: false, error: { kind: 'volume-room' },
  });
  const got = runProbes(vol, atEnu(0, 0, 60), rays.map(inWorld));
  for (let i = 0; i < 3; i++) {
    for (let b = 0; b < 4; b++) {
      const refVal = ref.radianceWm2SrUm[i * 4 + b]!;
      const gotVal = got[i]!.light4[b]!;
      expect(Math.abs(gotVal - refVal) / Math.max(refVal, 1)).toBeLessThan(0.18);
    }
  }
  const zenith = got[4]!;
  for (const channel of zenith.card.slice(0, 3)) expect(channel / zenith.card[3]!).toBeCloseTo(1, 5);
  expect(temperatureK(zenith.rgb)).toBeGreaterThan(11000);
  expect(got[0]!.rgb[2]).toBeGreaterThan(got[0]!.rgb[0] * 1.6);
  expect(got[2]!.rgb[0]).toBeGreaterThan(got[0]!.rgb[0] * 2.0);
  expect(got[3]!.rgb[2]).toBeGreaterThan(got[3]!.rgb[0]);

  const coast = (heightM?: number, withRelief = false) => packCloudVolume({
    east, north, up, surfaceM, leastM: box.leastM, sizeM: box.sizeM, minStepM: 80,
    freezeM: 4000, glaciationM: 7500, clusters: [], puffs: [], sheets: [], lamps: vol.lamps, airData,
    sky: {
      radiusKm: surfaceM / 1000, topKm: 16, hours: 48, eyeDir: up, flowKmH: [0, 0, 0],
      starDir: inWorld(sunDir), sheets: [], billows: new Float32Array(4),
      relief: withRelief ? { c: up, halfKm: 4, nx: 8, hiKm: 0.05,
        h: new Float32Array(64), mat: new Float32Array(128), top: [] } : undefined,
      surf: heightM === undefined ? undefined : { width: 1, height: 1, data: new Float32Array([heightM, 0, 1, 300, 5, 0]) },
    },
  });
  const down: Vector3 = [0, 0, -1];
  const sea = runProbes(coast(-4000), [0, 0, surfaceM + 400], [down])[0]!;
  const land = runProbes(coast(1200), [0, 0, surfaceM + 400], [down])[0]!;
  const missing = coast();
  const reliefOnly = coast(undefined, true);
  const unshaded = runProbes(missing, [0, 0, surfaceM + 400], [down])[0]!;
  expect(runProbes(reliefOnly, [0, 0, surfaceM + 400], [down])[0]!.light4).toEqual(unshaded.light4);
  expect(unshaded.rgb[2]).toBeLessThan(sea.rgb[2]);
  expect(sea.rgb[2]).toBeGreaterThan(sea.rgb[0]);
  expect(land.rgb[0]).toBeGreaterThan(sea.rgb[0]);
  const orbitRays = [direction(-90, 0), direction(-14, 0), direction(-12.3, 0)];
  const orbit = runProbes(vol, atEnu(0, 0, 150_000), orbitRays.map(inWorld));
  expect(orbit[0]!.rgb[2]).toBeGreaterThan(orbit[0]!.rgb[0] * 1.4);
  expect(orbit[2]!.rgb[2]).toBeGreaterThan(orbit[0]!.rgb[2] * 1.2);
}, 120000);

it('conserves light on thick sunlit clouds, shows Mie silver lining and blue air in front of far clouds', async () => {
  await scheduler.yield();
  const profile = earthProfile();
  const sunDir = direction(60, 270);
  const lamp = { id: 'sun', radiusRad: profile[8]!, eastNorthUp: sunDir, fluxWm2Um: [...profile.slice(26, 30)], reflected: false };
  const airData = valueOf(await packAirTables({ opticalProfile: profile, lamps: [lamp], includeRain: false }));

  const deckSheet: CloudSheetInput = {
    kind: 0, baseM: 1200, topM: 3200, extPerM: 0.045, cover: 0.98, cellWidthM: 1600,
    lumpiness: 0.2, rolls: 0, iceShare: 0, holes: 0, dirSin: 1, dirCos: 0, seed: 7,
  };
  const box = cloudBoxBounds(east, north, up, surfaceM, 0, 0, 20000, 20000, 500, 5000);
  const vol = packCloudVolume({
    east, north, up, surfaceM,
    leastM: box.leastM, sizeM: box.sizeM,
    freezeM: 5000, glaciationM: 8000, minStepM: 45, maxSteps: 220,
    clusters: [], puffs: [], sheets: [deckSheet],
    lamps: [{ direction: inWorld(sunDir), angularRadiusRad: lamp.radiusRad, fluxNmgy: [1, 1, 1], kind: 0 }],
    lightGrid: {
      originM: [0, 0, 0], axisX: east, axisY: north, axisZ: up,
      sizeM: [40000, 40000, 4500], nx: 8, ny: 8, nz: 8,
      surfaceM, baseM: 500, skyNmgy: [0, 0, 0], groundNmgy: [0, 0, 0], localReachM: 400,
    },
    airData, seaSurface: true,
  });

  const down = runProbes(vol, [0, 0, surfaceM + 6000], [[0, 0, -1]]);
  const topRgb = down[0]!.rgb;
  expect(topRgb[0]).toBeGreaterThan(20000);
  expect(Math.max(topRgb[0], topRgb[1], topRgb[2]) / Math.min(topRgb[0], topRgb[1], topRgb[2])).toBeLessThan(1.25);

  const nearCloud = packCloudVolume({
    east, north, up, surfaceM,
    leastM: cloudBoxBounds(east, north, up, surfaceM, 0, 0, 60000, 60000, 800, 5000).leastM,
    sizeM: cloudBoxBounds(east, north, up, surfaceM, 0, 0, 60000, 60000, 800, 5000).sizeM,
    freezeM: 5000, glaciationM: 8000, minStepM: 40, maxSteps: 240,
    clusters: [
      { centerEastM: 4000, centerNorthM: 0, centerHeightM: 2200, boundRadiusM: 1800, puffFirst: 0, puffCount: 1, carveScaleM: 42, flags: 0 },
      { centerEastM: 45000, centerNorthM: 0, centerHeightM: 2200, boundRadiusM: 1800, puffFirst: 1, puffCount: 1, carveScaleM: 42, flags: 0 },
    ],
    puffs: [
      { eastM: 4000, northM: 0, heightM: 2200, radiusM: 1000, squash: 0.9, dry: 0, baseM: 1200, extScale: 1 },
      { eastM: 45000, northM: 0, heightM: 2200, radiusM: 1000, squash: 0.9, dry: 0, baseM: 1200, extScale: 1 },
    ],
    sheets: [],
    lamps: [{ direction: inWorld(sunDir), angularRadiusRad: lamp.radiusRad, fluxNmgy: [1, 1, 1], kind: 0 }],
    airData,
  });
  const nearRes = runProbes(nearCloud, atEnu(0, 0, 2200), [inWorld(unit([1, 0, 0]))])[0]!;
  // source: spherical curvature lift 44^2/(2*6371) = 152 m so both rays strike the same puff equator height (2200 m).
  const farRes = runProbes(nearCloud, atEnu(6000, 0, 2050), [inWorld(unit([1, 0, 0]))])[0]!;
  expect(farRes.rgb[2]).toBeGreaterThan(nearRes.rgb[2] * 0.35 + 4500);
  const lowSun = direction(15, 270);
  const lowLamp = { id: 'sun', radiusRad: profile[8]!, eastNorthUp: lowSun, fluxWm2Um: [...profile.slice(26, 30)], reflected: false };
  const lowAir = valueOf(await packAirTables({ opticalProfile: profile, lamps: [lowLamp], includeRain: false }));
  const shadedCloud = packCloudVolume({
    east, north, up, surfaceM,
    leastM: cloudBoxBounds(east, north, up, surfaceM, 0, 0, 60000, 60000, 800, 5000).leastM,
    sizeM: cloudBoxBounds(east, north, up, surfaceM, 0, 0, 60000, 60000, 800, 5000).sizeM,
    freezeM: 5000, glaciationM: 8000, minStepM: 40, maxSteps: 240,
    clusters: [
      { centerEastM: 4000, centerNorthM: 0, centerHeightM: 2200, boundRadiusM: 1800, puffFirst: 0, puffCount: 1, carveScaleM: 42, flags: 0 },
      { centerEastM: 45000, centerNorthM: 0, centerHeightM: 2200, boundRadiusM: 1800, puffFirst: 1, puffCount: 1, carveScaleM: 42, flags: 0 },
    ],
    puffs: [
      { eastM: 4000, northM: 0, heightM: 2200, radiusM: 1000, squash: 0.9, dry: 0, baseM: 1200, extScale: 1 },
      { eastM: 45000, northM: 0, heightM: 2200, radiusM: 1000, squash: 0.9, dry: 0, baseM: 1200, extScale: 1 },
    ],
    sheets: [],
    lamps: [{ direction: inWorld(lowSun), angularRadiusRad: lowLamp.radiusRad, fluxNmgy: [1, 1, 1], kind: 0 }],
    airData: lowAir,
  });
  const nearLow = runProbes(shadedCloud, atEnu(0, 0, 2200), [inWorld(unit([1, 0, 0]))])[0]!;
  const farLow = runProbes(shadedCloud, atEnu(6000, 0, 2050), [inWorld(unit([1, 0, 0]))])[0]!;
  expect(farLow.rgb[2] / Math.max(farLow.rgb[0], 1)).toBeGreaterThan(nearLow.rgb[2] / Math.max(nearLow.rgb[0], 1));

  const sunwardVol = packCloudVolume({
    east, north, up, surfaceM,
    leastM: cloudBoxBounds(east, north, up, surfaceM, 0, 0, 6000, 6000, 500, 5000).leastM,
    sizeM: cloudBoxBounds(east, north, up, surfaceM, 0, 0, 6000, 6000, 500, 5000).sizeM,
    freezeM: 5000, glaciationM: 8000, minStepM: 35, maxSteps: 180,
    clusters: [{ centerEastM: 0, centerNorthM: 0, centerHeightM: 2200, boundRadiusM: 1600, puffFirst: 0, puffCount: 1, carveScaleM: 42, flags: 0 }],
    puffs: [{ eastM: 0, northM: 0, heightM: 2200, radiusM: 900, squash: 0.9, dry: 0.15, baseM: 1200, extScale: 0.15 }],
    sheets: [],
    lamps: [{ direction: inWorld(sunDir), angularRadiusRad: lamp.radiusRad, fluxNmgy: [1, 1, 1], kind: 0 }],
    airData,
  });
  const silverEdge = runProbes(sunwardVol, atEnu(0, 1000, 400), [inWorld(direction(57, 270))])[0]!;
  const sideView = runProbes(sunwardVol, atEnu(-2000, 0, 2200), [inWorld(direction(0, 0))])[0]!;
  expect(silverEdge.rgb[0]).toBeGreaterThan(sideView.rgb[0] * 1.5);

  const fineSlab = runProbes(vol, [0, 0, surfaceM + 6000], [[0, 0, -1]], 0.0005)[0]!.rgb;
  const coarseSlab = runProbes(vol, [0, 0, surfaceM + 6000], [[0, 0, -1]], 0.05)[0]!.rgb;
  expect(Math.abs(coarseSlab[1] - fineSlab[1]) / Math.max(fineSlab[1], 1)).toBeLessThan(0.22);

  const iceSheet: CloudSheetInput = {
    kind: 1, baseM: 8500, topM: 9600, extPerM: 0.0012, cover: 0.95, cellWidthM: 2000,
    threads: 0.4, fallDepthM: 400, iceShare: 1, dirSin: 0, dirCos: 1, trailEastM: 0, trailNorthM: -200, seed: 3,
  };
  const iceBox = cloudBoxBounds(east, north, up, surfaceM, 0, 0, 40000, 40000, 7500, 10500);
  const iceVol = packCloudVolume({
    east, north, up, surfaceM,
    leastM: iceBox.leastM, sizeM: iceBox.sizeM,
    freezeM: 4000, glaciationM: 7000, minStepM: 80, maxSteps: 180,
    clusters: [], puffs: [], sheets: [iceSheet],
    lamps: [{ direction: inWorld(sunDir), angularRadiusRad: lamp.radiusRad, fluxNmgy: [1, 1, 1], kind: 0 }],
    airData,
  });
  const haloRays = [direction(60 - 17, 270), direction(60 - 22.2, 270), direction(60 - 29, 270)];
  const haloRes = runProbes(iceVol, atEnu(0, 0, 100), haloRays.map(inWorld));
  expect(haloRes[1]!.rgb[1]).toBeGreaterThan(haloRes[0]!.rgb[1] * 1.15);
  expect(haloRes[1]!.rgb[1]).toBeGreaterThan(haloRes[2]!.rgb[1] * 1.15);
}, 120000);

it('keeps space remnants untouched through the same unified march without air', () => {
  const rem = packRemnantVolume({
    center: [0, 0, 0], radius: 10, fieldAxis: [0, 0, 1], along: 1, slope: 0.08, behind: 0.08,
    strandAmp: 0.4, dustPerUnit: 0.02, o3Rgb: [0.1, 0.7, 0.9], smoothGlow: 0.08,
    haRgb: [0.9, 0.2, 0.1], s2Rgb: [0.8, 0.3, 0.1], shellThick: 0.25, seed: 11,
  });
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set([0, -30, 0, 2 / 32, 0, 0, 0, -2 / 32, 1, 0, 0, 32, 0, 0, 1, 1, 0, -1, 0, 0]);
  const tiled = valueOf(volumeTiles([{ cell: [0, 0, 0], frame, volumes: [rem] } as VolumeSpace], view, 32, 32, 1, 32, 1e7));
  const out = new Float32Array(4);
  const code = remnantVolumeCode() + `
@group(0) @binding(14) var<storage, read_write> remOut: array<vec4f>;
@compute @workgroup_size(1) fn probeRem() {
  let r = marchVolume(0u, normalize(vec3f(0.28, 1.0, 0.0)), 0.004, 0.5, 1e30);
  remOut[0] = vec4f(r.light, f32(r.steps));
}`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('probeRem', 1, {
    0: {
      4: tiled.data[0]!, 5: tiled.data[1]!, 6: tiled.data[2]!, 7: tiled.data[3]!, 8: tiled.data[4]!,
      9: tiled.extras[0]!, 14: out, 16: tiled.airData,
    },
  });
  expect(out[0]! + out[1]! + out[2]!).toBeGreaterThan(0.01);
  expect(out[3]!).toBeGreaterThan(2);
}, 30000);
