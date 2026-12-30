import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildLocalQuadtreeAtlas, buildProceduralSphereAtlas, type PackedAtlas } from './bounds';
import {
  findEarthErgPose,
  findEarthGlacierPose,
  findEarthRiverPose,
  findIceChaosPose,
  findLavaCrustPose,
  findMarsPlainPose,
  openPlanetSurfaceView,
  type PlanetPose,
} from './planet-bridge';
import { cameraFromPose } from './worlds';
import { WORLDS, prepare } from '../../../../../src/makers/land/surfaces/worlds';
import { landOf } from '../../../../../src/makers/land/surfaces/relief/height';
import { SIDE, type Map2 } from '../../../../../src/makers/land/terrain/relief/surface';
import { VERSION, type Store } from '../../../../../src/makers/land/terrain/relief/store';
import { nativeGroundReady, renderGroundCpu, writeGridPng, writeOldRealNewPng, writeSideBySidePng } from './native-ground';

const ROOT = join(import.meta.dirname, '../../../../..');
const LAND_CACHE = '/tmp/almagest-land-cache';
const CACHE_PLANES = ['h', 'A', 'U', 'water', 'arm', 'ice', 'fresh', 'past', 'now'] as const;

function attachEarthNodeStore(): void {
  const w = prepare(WORLDS.earth);
  const land = landOf(w);
  land.keep = 24;
  if (land.store) return;
  const dir = `${LAND_CACHE}/earth-like-${VERSION}`;
  mkdirSync(dir, { recursive: true });
  const atomicWrite = (path: string, data: Uint8Array) => {
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, data);
    renameSync(tmp, path);
  };
  land.store = {
    once(k: string, make: () => Float32Array[]): Float32Array[] {
      const path = `${dir}/${k}.arr`;
      if (existsSync(path)) {
        const r = readFileSync(path);
        const a = r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength);
        const header = new Int32Array(a, 0, 16);
        const out: Float32Array[] = [];
        let offset = header.byteLength;
        for (let i = 0; i < header[0]!; i++) {
          const field = new Float32Array(a, offset, header[i + 1]!);
          offset += field.byteLength;
          out.push(field);
        }
        return out;
      }
      const fields = make();
      const header = new Int32Array(16);
      header[0] = fields.length;
      fields.forEach((x, i) => { header[i + 1] = x.length; });
      const data = new Uint8Array(fields.reduce((n, x) => n + x.byteLength, header.byteLength));
      data.set(new Uint8Array(header.buffer));
      let offset = header.byteLength;
      for (const x of fields) {
        data.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), offset);
        offset += x.byteLength;
      }
      atomicWrite(path, data);
      return fields;
    },
    has(k: string): boolean { return existsSync(`${dir}/${k}.bin`); },
    get(k: string): Map2 | null {
      const path = `${dir}/${k}.bin`;
      if (!existsSync(path)) return null;
      const r = readFileSync(path);
      const a = r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength);
      const h = new Float64Array(a, 0, 8);
      const N = SIDE * SIDE;
      const pl = (n: number) => new Float32Array(a, (16 + n * N) * 4, N);
      return { level: h[0]!, f: h[1]!, i: h[2]!, j: h[3]!, dx: h[4]!, step: h[5]!, u0: h[6]!, v0: h[7]!, n: SIDE, h: pl(0), A: pl(1), U: pl(2), water: pl(3), arm: pl(4), ice: pl(5), fresh: pl(6), past: pl(7), now: pl(8), rec: new Int32Array(a, (16 + CACHE_PLANES.length * N) * 4, N), seconds: 0 };
    },
    put(k: string, m: Map2): void {
      const path = `${dir}/${k}.bin`;
      if (existsSync(path)) return;
      const N = SIDE * SIDE;
      const b = new Float32Array(16 + N * (CACHE_PLANES.length + 1));
      new Float64Array(b.buffer, 0, 8).set([m.level, m.f, m.i, m.j, m.dx, m.step, m.u0, m.v0]);
      CACHE_PLANES.forEach((q, n) => b.set(m[q], 16 + n * N));
      new Int32Array(b.buffer, (16 + CACHE_PLANES.length * N) * 4, N).set(m.rec);
      atomicWrite(path, new Uint8Array(b.buffer));
    },
  } as unknown as Store;
}

function meanGroundLuma(rgba: Uint8Array, pixels: Uint32Array): number {
  let sum = 0;
  let hits = 0;
  const n = pixels.length / 2;
  for (let i = 0; i < n; i++) {
    if (((pixels[2 * i + 1]! >>> 24) & 1) === 0) continue;
    const r = rgba[4 * i]! / 255;
    const g = rgba[4 * i + 1]! / 255;
    const b = rgba[4 * i + 2]! / 255;
    sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    hits++;
  }
  return hits ? sum / hits : 0;
}

function quadtreeOriginForCamera(azDeg: number, spanM: number): readonly [number, number] {
  const az = (azDeg * Math.PI) / 180;
  const fx = Math.sin(az);
  const fy = Math.cos(az);
  const cx = fx * spanM * 0.36;
  const cy = fy * spanM * 0.36;
  return [cx - spanM * 0.5, cy - spanM * 0.5];
}

const tick = () => new Promise<void>(resolve => setImmediate(resolve));
const sphereAtlasCache = new Map<string, PackedAtlas>();

async function renderPlanetProof(
  label: string,
  pose: PlanetPose,
  options: {
    oldPng?: string;
    realPhoto?: string;
    heroSpanM: number;
    heroMaxLevel?: number;
    heroMaxPages?: number;
    orbitExposure: number;
    orbitLevel?: number;
    scale1mSpanM?: number;
    scale100mSpanM?: number;
    scale10kmSpanM?: number;
  },
) {
  if (pose.kind === 'earth') attachEarthNodeStore();
  const view = openPlanetSurfaceView(pose);
  const { world, surfaceWorld, sample, samplePage, sphereSample, sampleSpherePage, cameraFor, buildSceneData } = view;

  if (options.oldPng || options.realPhoto) {
    const heroW = 960;
    const heroH = 600;
    const heroCam = cameraFor(heroW, heroH);
    const [ox, oy] = quadtreeOriginForCamera(pose.azDeg, options.heroSpanM);
    const heroAtlas = buildLocalQuadtreeAtlas(ox, oy, options.heroSpanM, heroCam, (x, y, tm) => sample(x, y, tm), {
      texelPx: 1.2,
      maxLevel: options.heroMaxLevel ?? 10,
      maxPages: options.heroMaxPages ?? 360,
      samplePage,
    });
    const heroWorld = {
      ...world,
      globalLowM: heroAtlas.lowM - 8,
      globalHighM: heroAtlas.highM + 16,
      maxSteep: Math.max(heroAtlas.maxSteep, world.maxSteep),
    };
    const sceneData = buildSceneData(heroCam.eyeM[2]);
    const hero = renderGroundCpu(heroWorld, heroAtlas, heroCam, { useConeStart: true, useSubBlocks: true, sceneData });
    console.log(`${label} hero ${heroW}x${heroH} (pages=${heroAtlas.pageCount}):`, hero.counts);
    expect(hero.counts.hitRays).toBeGreaterThan(heroCam.widthPx * heroCam.heightPx * 0.30);
    expect(hero.counts.meanSteps).toBeLessThan(34);
    if (options.oldPng) {
      const diff = writeSideBySidePng(join(ROOT, `.job/rounds/OLD-NEW-${label}.png`), join(ROOT, options.oldPng), hero.rgba, hero.width, hero.height, { leftLabel: 'OLD', rightLabel: 'NEW (WGSL CHECK)' });
      writeSideBySidePng(join(ROOT, `.job/rounds/CHECK-OLD-NEW-${label}.png`), join(ROOT, options.oldPng), hero.rgba, hero.width, hero.height, { leftLabel: 'OLD', rightLabel: 'CHECK' });
      console.log(`${label} OLD vs NEW(CHECK) diff:`, { mae: +diff.mae.toFixed(4), oldMeanLuma: +diff.oldMeanLuma.toFixed(4), newMeanLuma: +diff.newMeanLuma.toFixed(4) });
    }
    if (options.oldPng && options.realPhoto) {
      writeOldRealNewPng(
        join(ROOT, `.job/rounds/OLD-REAL-NEW-${label}.png`),
        join(ROOT, options.oldPng),
        join(ROOT, options.realPhoto),
        hero.rgba,
        hero.width,
        hero.height,
        'NEW (WGSL CHECK)',
      );
      writeOldRealNewPng(
        join(ROOT, `.job/rounds/CHECK-OLD-REAL-NEW-${label}.png`),
        join(ROOT, options.oldPng),
        join(ROOT, options.realPhoto),
        hero.rgba,
        hero.width,
        hero.height,
        'CHECK',
      );
    } else if (options.realPhoto) {
      writeSideBySidePng(
        join(ROOT, `.job/rounds/OLD-NEW-${label}.png`),
        join(ROOT, options.realPhoto),
        hero.rgba,
        hero.width,
        hero.height,
        { leftLabel: `REAL ${label}`, rightLabel: 'NEW (WGSL CHECK)' },
      );
      writeSideBySidePng(
        join(ROOT, `.job/rounds/CHECK-REAL-NEW-${label}.png`),
        join(ROOT, options.realPhoto),
        hero.rgba,
        hero.width,
        hero.height,
        { leftLabel: `REAL ${label}`, rightLabel: 'CHECK' },
      );
    }
  }

  const panelW = 480;
  const panelH = 300;
  const span1m = options.scale1mSpanM ?? 4000;
  const scales: { name: string; altM: number; pitchDeg: number; spanM: number; maxLevel: number; maxPages: number }[] = [
    { name: '1 M', altM: 1.6, pitchDeg: -10, spanM: span1m, maxLevel: span1m >= 8000 ? 11 : 10, maxPages: 110 },
    { name: '100 M', altM: 100, pitchDeg: -13, spanM: options.scale100mSpanM ?? 20000, maxLevel: 9, maxPages: 110 },
    { name: '10 KM', altM: 10000, pitchDeg: -38, spanM: options.scale10kmSpanM ?? 180000, maxLevel: 7, maxPages: 96 },
  ];

  const panels: { rgba: Uint8Array; width: number; height: number; label: string }[] = [];
  const lumas: number[] = [];

  for (const sc of scales) {
    await tick();
    const cam = cameraFor(panelW, panelH, sc.altM, sc.pitchDeg);
    const [ox, oy] = quadtreeOriginForCamera(pose.azDeg, sc.spanM);
    const atlas = buildLocalQuadtreeAtlas(ox, oy, sc.spanM, cam, (x, y, tm) => sample(x, y, tm), {
      texelPx: 1.8,
      maxLevel: sc.maxLevel,
      maxPages: sc.maxPages,
      samplePage,
    });
    const tuned = {
      ...world,
      globalLowM: atlas.lowM - 8,
      globalHighM: atlas.highM + 16,
      maxSteep: Math.max(atlas.maxSteep, world.maxSteep),
    };
    const sceneData = buildSceneData(cam.eyeM[2]);
    const res = renderGroundCpu(tuned, atlas, cam, { useConeStart: true, useSubBlocks: true, sceneData });
    const luma = meanGroundLuma(res.rgba, res.pixels);
    lumas.push(luma);
    console.log(`${label} ${sc.name}:`, { meanSteps: +res.counts.meanSteps.toFixed(1), p50: res.counts.p50Steps, hitRays: res.counts.hitRays, stoneHits: res.counts.stoneHits, meanLuma: +luma.toFixed(3) });
    expect(res.counts.hitRays).toBeGreaterThan(panelW * panelH * 0.28);
    expect(res.counts.meanSteps).toBeLessThan(38);
    panels.push({ rgba: res.rgba, width: res.width, height: res.height, label: `${label} ${sc.name}` });
  }

  await tick();
  const orbitRadiusM = surfaceWorld.R;
  const orbitLv = options.orbitLevel ?? 1;
  const cacheKey = `${pose.kind}:${orbitLv}`;
  let sphereAtlas = sphereAtlasCache.get(cacheKey);
  if (!sphereAtlas) {
    sphereAtlas = buildProceduralSphereAtlas(orbitRadiusM, (d, tx) => sphereSample(d, tx), orbitLv, sampleSpherePage);
    sphereAtlasCache.set(cacheKey, sphereAtlas);
  }
  const orbitDist = orbitRadiusM * 2.85;
  const orbitEye: [number, number, number] = [0, -orbitDist, orbitRadiusM * 0.55];
  const toCenter: [number, number, number] = [0, orbitDist, -orbitRadiusM * 0.55];
  const orbitCam = cameraFromPose(orbitEye, toCenter, [0, 0, 1], panelW, panelH, 42);
  const orbitSun: [number, number, number] = [0.68, -0.62, 0.39];
  const orbitSunLen = Math.hypot(...orbitSun);
  const orbitWorld = {
    ...world,
    radiusM: orbitRadiusM,
    globalLowM: sphereAtlas.lowM - 1000,
    globalHighM: sphereAtlas.highM + 1000,
    maxSteep: Math.max(sphereAtlas.maxSteep, 0.5),
    light: {
      ...world.light,
      exposure: options.orbitExposure,
      sunDir: [orbitSun[0] / orbitSunLen, orbitSun[1] / orbitSunLen, orbitSun[2] / orbitSunLen] as [number, number, number],
    },
    cover: { ...world.cover, waterLevelM: -1e9 },
  };
  const orbitScene = new Float32Array(36);
  orbitScene[32] = 1;
  const orbit = renderGroundCpu(orbitWorld, sphereAtlas, orbitCam, { useConeStart: true, useSubBlocks: true, sceneData: orbitScene });
  const orbitLuma = meanGroundLuma(orbit.rgba, orbit.pixels);
  console.log(`${label} orbit:`, { meanSteps: +orbit.counts.meanSteps.toFixed(1), p50: orbit.counts.p50Steps, hitRays: orbit.counts.hitRays, meanLuma: +orbitLuma.toFixed(3) });
  expect(orbit.counts.hitRays).toBeGreaterThan(panelW * panelH * 0.15);
  expect(orbit.counts.meanSteps).toBeLessThan(32);
  panels.push({ rgba: orbit.rgba, width: orbit.width, height: orbit.height, label: `${label} ORBIT` });

  const minL = Math.min(...lumas);
  const maxL = Math.max(...lumas);
  expect(minL).toBeGreaterThan(0.03);
  expect(maxL / Math.max(minL, 1e-4)).toBeLessThan(3.5);

  writeGridPng(join(ROOT, `.job/rounds/SCALES-${label}.png`), panels, 2);
  writeGridPng(join(ROOT, `.job/rounds/CHECK-SCALES-${label}.png`), panels, 2);
  if (pose.kind === 'earth') landOf(surfaceWorld).maps.clear();
}

describe.runIf(nativeGroundReady)('multi-world & multi-scale ground proof (1m, 100m, 10km, orbit)', () => {
  it('renders dune field beside OLD and REAL and across all 4 scales', async () => {
    attachEarthNodeStore();
    await renderPlanetProof('dunes', findEarthErgPose(), {
      oldPng: '.job/older/pictures/planet-land-2--land-dunes.png',
      realPhoto: '.job/real/dunes/Grand_Erg_Occidental_03.jpg',
      heroSpanM: 52000,
      heroMaxLevel: 10,
      heroMaxPages: 420,
      orbitExposure: 3.2,
      orbitLevel: 2,
      scale1mSpanM: 6000,
    });
  }, 600_000);

  it('renders glacier foot beside OLD and REAL and across all 4 scales', async () => {
    attachEarthNodeStore();
    await renderPlanetProof('glacier', findEarthGlacierPose(), {
      oldPng: '.job/older/pictures/planet-land-2--land-glacier.png',
      realPhoto: '.job/real/scree/Boulder_slope_beside_a_glacier_King_Citrine_Mine.jpg',
      heroSpanM: 150000,
      heroMaxLevel: 10,
      heroMaxPages: 320,
      orbitExposure: 3.2,
      orbitLevel: 2,
      scale1mSpanM: 16000,
      scale100mSpanM: 40000,
    });
  }, 600_000);

  it('renders river bank beside OLD and REAL and across all 4 scales', async () => {
    attachEarthNodeStore();
    await renderPlanetProof('river', findEarthRiverPose(), {
      oldPng: '.job/older/pictures/planet-land-2--land-river.png',
      realPhoto: '.job/real/water/Rapids_in_mountain_stream_Brancla._14-09-2023._actm._01.jpg',
      heroSpanM: 100000,
      heroMaxLevel: 10,
      heroMaxPages: 320,
      orbitExposure: 3.2,
      orbitLevel: 2,
      scale1mSpanM: 12000,
      scale100mSpanM: 32000,
    });
  }, 600_000);

  it('renders lava plain beside REAL and across all 4 scales', async () => {
    await renderPlanetProof('lava', findLavaCrustPose(), {
      realPhoto: '.job/real/lava/Erta_Ale-Formation_volcanique_1_.jpg',
      heroSpanM: 2400,
      heroMaxLevel: 10,
      heroMaxPages: 240,
      orbitExposure: 5.5,
      orbitLevel: 2,
    });
  }, 360_000);

  it('renders rust alien world (Mars) beside REAL and across all 4 scales', async () => {
    await renderPlanetProof('rust-alien', findMarsPlainPose(), {
      realPhoto: '.job/real/mars-ground/Curiosity_at_Teal_Ridge.jpg',
      heroSpanM: 2400,
      heroMaxLevel: 10,
      heroMaxPages: 240,
      orbitExposure: 6.5,
      orbitLevel: 2,
    });
  }, 360_000);

  it('renders airless cryo alien world (Europa ice) beside REAL and across all 4 scales', async () => {
    await renderPlanetProof('cryo-alien', findIceChaosPose(), {
      realPhoto: '.job/real/ice/Crevasses_glacier_blue_ice_NPS_Photo_17314316625_.jpg',
      heroSpanM: 32000,
      heroMaxLevel: 10,
      heroMaxPages: 240,
      orbitExposure: 1.85,
      orbitLevel: 2,
      scale1mSpanM: 4000,
    });
  }, 360_000);
});
