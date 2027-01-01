import { describe, expect, it } from 'vitest';
import { astronomicalUnitM, solarMassKg } from '../../../../../src/core/physics/constants';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { CONE_PARTS, coneSamples } from '../../../../../src/core/physics/light/filters/cones';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import type { Sight } from '../../../../../src/engine/render/picture/projection';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { keptSurfaceField, type Vec3 } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import { cutFor, evenly, MAT, matDepth, matField, type MatStar } from '../../../../../src/makers/life/star-life/growth/mat';
import { dwarfRadius, PAIRS } from '../../../../../src/universe/systems/stars/feeding/record';
import { DAY, SUN_K, SUN_M } from '../../../../../src/universe/systems/record';
import { steps } from '../../../../../src/universe/time/clock';
import { able, runNative, runReference } from '../../../helpers/native';
import rayStepWgsl from '../../../../../src/core/math/integration/ray-step.wgsl?raw';
import latticeWgsl from '../../../../../src/core/random/lattice.wgsl?raw';
import noiseWgsl from '../../../../../src/engine/render/shaders/star-noise.wgsl?raw';
import surfaceWgsl from '../../../../../src/kinds/cosmos/star/sun/surface.wgsl?raw';
import starLifeWgsl from '../../../../../src/kinds/cosmos/star/picture/star-life.wgsl?raw';
import neutronWgsl from '../../../../../src/kinds/cosmos/star/neutron/index.wgsl?raw';
import cellsWgsl from '../../../../../src/kinds/cosmos/star/cells.wgsl?raw';
import giantRayWgsl from '../../../../../src/kinds/cosmos/star/giant/ray.wgsl?raw';
import giantIndexWgsl from '../../../../../src/kinds/cosmos/star/giant/index.wgsl?raw';
import erfWgsl from '../../../../../src/core/math/integration/erf.wgsl?raw';
import coronaWgsl from '../../../../../src/kinds/cosmos/star/corona/index.wgsl?raw';
import { packEuvCoronaRows, packPulsarWebThreadPass } from '../../../../../src/kinds/cosmos/star/picture/corona-pack';
import { makePulsarWebThreads, WEB_ALONG } from '../../../../../src/kinds/cosmos/star/corona/pulsar-web-threads';
import { sunNow } from '../../../../../src/kinds/cosmos/star/sun/sunspots';
import { lookMatrix } from '../../../../../src/engine/render/camera/graph/looks';
import { bandAmbientStarlight, bandExtinction, hueOf } from '../../../../../src/kinds/cosmos/star/gas/light';
import { giantRows } from '../../../../../src/kinds/cosmos/star/giant/index';
import { StarTableCache } from '../../../../../src/kinds/cosmos/star/picture/cache';
import {
  daylightWhiteBalance,
  meanDiscRadianceNmgy,
  packStars,
  STAR_FLAG_FEEDING,
  STAR_FLAG_NEUTRON,
  STAR_FLAG_PULSAR_WEB,
  STAR_FLAG_STAR_LIFE,
  STAR_FLAG_THREADS,
  STAR_HEADER_VEC4S,
  starComposeUniformWords,
  type StarInput,
} from '../../../../../src/kinds/cosmos/star/picture/pack';
import { packPulsarWebRows, pulsarWebSeedBuffer } from '../../../../../src/kinds/cosmos/star/picture/pulsar-web';
import { starRecordFromSphere } from '../../../../../src/kinds/cosmos/star/picture/records';
import { mergeHitGrid } from '../../../../../src/engine/render/light/hit-grids';
import { starComposeCode } from '../../../../../src/kinds/cosmos/star/picture/shader-code';
import { glowLogShift, glowRows } from '../../../../../src/kinds/cosmos/star/neutron/index';

const EYE_BANDS: Bands = {
  channels: [coneSamples(0, CONE_PARTS), coneSamples(1, CONE_PARTS), coneSamples(2, CONE_PARTS)],
  z: 0,
};

const HARD_XRAY_BANDS: Bands = {
  channels: [
    [[1.239842e-3 / 4.5, 1]],
    [[1.239842e-3 / 17.3, 1]],
    [[1.239842e-3 / 54.8, 1]],
  ],
  widths: [1.33, 1.0, 1.0],
  z: 0,
};

const AXES = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const;

function lookSight(eye: readonly [number, number, number]): Sight {
  const fLen = Math.hypot(eye[0], eye[1], eye[2]) || 1;
  const fwd: [number, number, number] = [-eye[0] / fLen, -eye[1] / fLen, -eye[2] / fLen];
  const upRef: [number, number, number] = Math.abs(fwd[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const rx = fwd[1] * upRef[2] - fwd[2] * upRef[1];
  const ry = fwd[2] * upRef[0] - fwd[0] * upRef[2];
  const rz = fwd[0] * upRef[1] - fwd[1] * upRef[0];
  const rLen = Math.hypot(rx, ry, rz) || 1;
  const right: [number, number, number] = [rx / rLen, ry / rLen, rz / rLen];
  const up: [number, number, number] = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  return {
    eye: [eye[0], eye[1], eye[2]],
    camera: v => [
      v[0] * right[0] + v[1] * right[1] + v[2] * right[2],
      -(v[0] * up[0] + v[1] * up[1] + v[2] * up[2]),
      v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2],
    ],
    ray: ({ width, height, focalPx }, x, y) => {
      const rx0 = right[0] * (x + 0.5 - width / 2) - up[0] * (y + 0.5 - height / 2) + fwd[0] * focalPx;
      const ry0 = right[1] * (x + 0.5 - width / 2) - up[1] * (y + 0.5 - height / 2) + fwd[1] * focalPx;
      const rz0 = right[2] * (x + 0.5 - width / 2) - up[2] * (y + 0.5 - height / 2) + fwd[2] * focalPx;
      const l = Math.hypot(rx0, ry0, rz0) || 1;
      return [rx0 / l, ry0 / l, rz0 / l];
    },
  };
}

function nativeNeutronWgsl(): string {
  return `
${latticeWgsl}
${noiseWgsl}
struct StarView { focal: f32, flags: u32, mode: u32, remnants: u32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, glow: vec3f, albedo: f32, id: u32, star: f32, at: vec2f, ahead: f32 }
struct NsTestCfg { width: u32, height: u32, base: u32, pad: u32, focal: f32, wm2R: f32, wm2G: f32, wm2B: f32 }
@group(0) @binding(0) var<uniform> cfg: NsTestCfg;
@group(0) @binding(1) var<storage, read> headers: array<vec4f>;
@group(0) @binding(2) var<storage, read> tables: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> out_rgb: array<vec4f>;
var<private> view: StarView;
fn table_texel(_slot: u32, i: u32) -> vec4f { return tables[cfg.base + i]; }
${neutronWgsl}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) raw: vec3u) {
  let px = raw.x % cfg.width;
  let py = raw.x / cfg.width;
  if (px >= cfg.width || py >= cfg.height) { return; }
  let w = f32(cfg.width);
  let h = f32(cfg.height);
  let pScreen = vec2f((f32(px) + 0.5 - 0.5 * w) / cfg.focal, -(f32(py) + 0.5 - 0.5 * h) / cfg.focal);
  let d = normalize(vec3f(pScreen, -1.0));
  view = StarView(cfg.focal, 0u, 2u, 0u);
  let h0 = headers[0]; let h1 = headers[1]; let h2 = headers[2]; let h5 = headers[5]; let h6 = headers[6];
  let b = Ball(h0.xyz, h0.w, h1.x, h2.xyz, h1.z, 0u, 1.0, vec2f(h5.w, h6.x), h6.y);
  let seen = ns_look(b, pScreen, d, true, vec2u(px, py));
  out_rgb[py * cfg.width + px] = vec4f(seen.light * vec3f(cfg.wm2R, cfg.wm2G, cfg.wm2B), seen.through);
}
`;
}

describe('star picture parity and physics invariants', () => {
  it.skipIf(!able)('matches star-life matField and matDepth in WGSL to TS reference across 200 points', () => {
    const field = keptSurfaceField();
    const matStar: MatStar = { field, seed: 12, super: 0.043, hours: 100.5 };
    const pts = evenly(200);
    const poleData = new Float32Array(Math.max(1, field.poles.length) * 4);
    field.poles.forEach((p, i) => poleData.set([p.at[0], p.at[1], p.at[2], p.q], 4 * i));

    const probeWgsl = `
${latticeWgsl}
${noiseWgsl}
${surfaceWgsl}
${starLifeWgsl}
@group(0) @binding(0) var<storage, read> pcfg: array<vec4f>;
@group(0) @binding(1) var<storage, read> sun_poles: array<vec4f>;
@group(0) @binding(2) var<storage, read> dirs: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> results: array<vec2f>;
var<private> sun: SunRow;
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let r0 = pcfg[0];
  let r1 = pcfg[1];
  let r2 = pcfg[2];
  let r3 = pcfg[3];
  if (i >= u32(r3.z)) { return; }
  sun.m = r0.xyz; sun.rss = r0.w; sun.poles = r1.w;
  sun.seed = r1.y; sun.t = r1.z; sun.super_ = r1.x;
  let n = normalize(dirs[i].xyz);
  let f = sl_mat_field(n, r2.w, u32(r2.x), r2.y, r2.z, r1.x, true);
  let d = sl_mat_depth(f, r3.x, r3.y);
  results[i] = vec2f(f, d);
}
`;
    const dirBuf = new Float32Array(pts.length * 4);
    pts.forEach((p, i) => dirBuf.set([p[0], p[1], p[2], 0], 4 * i));

    for (const [days, rot, soft, cut] of [[0, 0, MAT.soft, 0.05], [1.3, 1, MAT.foundering, -0.2]] as const) {
      const cfgFloats = new Float32Array([
        field.m[0], field.m[1], field.m[2], field.rss,
        matStar.super, matStar.seed, matStar.hours, field.poles.length,
        MAT.seed, days, rot, 0.005,
        cut, soft, pts.length, 0,
      ]);

      const out = runNative(probeWgsl, [cfgFloats, poleData, dirBuf, new Float32Array(pts.length * 2)], pts.length);
      let maxFieldDiff = 0;
      let maxDepthDiff = 0;
      for (let i = 0; i < pts.length; i++) {
        const expectedF = matField(matStar, { seed: MAT.seed, days, rot }, pts[i] as Vec3, 0.005);
        const expectedD = matDepth(expectedF, cut, soft);
        maxFieldDiff = Math.max(maxFieldDiff, Math.abs(out[2 * i]! - expectedF));
        maxDepthDiff = Math.max(maxDepthDiff, Math.abs(out[2 * i + 1]! - expectedD));
      }
      expect(maxFieldDiff).toBeLessThan(0.02);
      expect(maxDepthDiff).toBeLessThan(0.03);
    }

    const refCfg = new Float64Array([
      field.m[0], field.m[1], field.m[2], field.rss,
      matStar.super, matStar.seed, matStar.hours, field.poles.length,
      MAT.seed, 1.3, 1, 0.005,
      -0.2, MAT.foundering, 50, 0,
    ]);
    const refPole = Float64Array.from(field.poles.flatMap(p => [p.at[0], p.at[1], p.at[2], p.q]));
    const refDirs = Float64Array.from(pts.slice(0, 50).flatMap(p => [p[0], p[1], p[2], 0]));
    const refOut = runReference(probeWgsl, [refCfg, refPole, refDirs, new Float64Array(100)], 50);
    let maxRefFieldDiff = 0;
    let maxRefDepthDiff = 0;
    for (let i = 0; i < 50; i++) {
      const expectedF = matField(matStar, { seed: MAT.seed, days: 1.3, rot: 1 }, pts[i] as Vec3, 0.005);
      const expectedD = matDepth(expectedF, -0.2, MAT.foundering);
      maxRefFieldDiff = Math.max(maxRefFieldDiff, Math.abs(refOut[2 * i]! - expectedF));
      maxRefDepthDiff = Math.max(maxRefDepthDiff, Math.abs(refOut[2 * i + 1]! - expectedD));
    }
    expect(maxRefFieldDiff).toBeLessThan(1e-4);
    expect(maxRefDepthDiff).toBeLessThan(1e-4);
  });

  it('uses leaves() TiO opacity for cool stars and preserves exact Planck for hot stars', () => {
    const giantEye = meanDiscRadianceNmgy(3600, EYE_BANDS);
    const plainGiant = EYE_BANDS.channels.map(ch => ch.reduce((s, [um, w]) => s + w * radiance(3600, um, 0), 0));
    expect(giantEye[2]! / giantEye[0]!).toBeLessThan(plainGiant[2]! / plainGiant[0]! * 0.65);

    const sunEye = meanDiscRadianceNmgy(5778, EYE_BANDS);
    const plainSun = EYE_BANDS.channels.map(ch => ch.reduce((s, [um, w]) => s + w * radiance(5778, um, 0), 0));
    expect(sunEye[0]!).toBeCloseTo(plainSun[0]!, 4);
    expect(sunEye[1]!).toBeCloseTo(plainSun[1]!, 4);
    expect(sunEye[2]!).toBeCloseTo(plainSun[2]!, 4);
  });

  it('deduplicates feeding-pair donor sphere and keeps glowLogShift consistent between optical and hard X-ray bands', () => {
    expect(glowLogShift(EYE_BANDS)).toBe(0);
    const shift = glowLogShift(HARD_XRAY_BANDS);
    expect(shift).toBeGreaterThan(20);
    const shifted = glowRows(HARD_XRAY_BANDS, shift);
    let maxVal = -Infinity;
    for (let i = 0; i < shifted.length; i += 4) {
      maxVal = Math.max(maxVal, shifted[i]!, shifted[i + 1]!, shifted[i + 2]!);
    }
    expect(maxVal).toBeLessThan(70);

    const channels = channelsOf(EYE_BANDS);
    if (!channels.ok) throw new Error('EYE_BANDS invalid');
    const kept = PAIRS['dwarf-nova'];
    const feeds = {
      eater: { kind: 'white dwarf' as const, mass: kept.eater.mass, radius: dwarfRadius(kept.eater.mass), kelvin: kept.eater.kelvin },
      giver: { mass: kept.giver.mass, kelvin: 7200 },
      hours: kept.hours,
      rate: kept.rate,
      through: kept.through,
      field: kept.eater.field,
      lean: kept.eater.lean,
      leanAt: kept.eater.leanAt,
    };
    const donorPos: [number, number, number] = [1.5e9, 0, 0];
    const eaterSphere = {
      id: 'eater',
      position: [0, 0, 0] as [number, number, number],
      radiusM: dwarfRadius(kept.eater.mass),
      temperatureK: kept.eater.kelvin,
      eats: { feeds, seed: 13, axes: [...AXES], period: kept.hours * 3600, since: 0n, giver: 'donor' },
    };
    const donorSphere = {
      id: 'donor',
      position: donorPos,
      radiusM: 3.5e8,
      temperatureK: 7200,
      star: { seed: 13, day: kept.hours * 3600, gravity: 400, axes: [...AXES] },
    };
    const eaterRec = starRecordFromSphere(eaterSphere, 'g>s>eater', 'g', 0n, {
      companion: { id: 'donor', positionM: donorPos, radiusM: donorSphere.radiusM, temperatureK: donorSphere.temperatureK },
    });
    const donorRec = starRecordFromSphere(donorSphere, 'g>s>donor', 'g', 0n);
    const sight = lookSight([0, -5e9, 2e9]);
    const cache = new StarTableCache();
    const packed = packStars(
      [
        { record: eaterRec, sight, emitterId: 1, laid: undefined },
        { record: donorRec, sight, emitterId: 2, laid: undefined },
      ],
      { width: 320, height: 200, focalPx: 400 },
      channels.value,
      cache,
      true,
    );
    expect(packed.ok).toBe(true);
    if (!packed.ok) return;
    expect(packed.value.starCount).toBe(1);
    const flags = new Uint32Array(packed.value.headers.buffer)[8 + 3]!;
    expect(flags & STAR_FLAG_FEEDING).not.toBe(0);
    // Feeding pair innerLight (row 7 of table) stays finite and matched to optical scale (no exp(logShift) blowout)
    const feedOff = new Uint32Array(packed.value.headers.buffer)[31]!;
    const innerR = packed.value.tables[4 * (feedOff + 7)]!;
    expect(Number.isFinite(innerR)).toBe(true);
    expect(innerR).toBeGreaterThan(0);
    expect(innerR).toBeLessThan(1e24);

    // In hard X-rays where logShift > 0, innerLight is scaled down by exp(-logShift) so composeStars exp(+logShift) restores exact physical radiance
    const hxChannels = channelsOf(HARD_XRAY_BANDS);
    if (!hxChannels.ok) throw new Error('HARD_XRAY_BANDS invalid');
    const packedX = packStars([{ record: eaterRec, sight, emitterId: 1, laid: undefined }], { width: 320, height: 200, focalPx: 400 }, hxChannels.value, cache, true);
    expect(packedX.ok).toBe(true);
    if (packedX.ok) {
      const feedOffX = new Uint32Array(packedX.value.headers.buffer)[31]!;
      const innerX = packedX.value.tables[4 * (feedOffX + 7)]!;
      expect(Number.isFinite(innerX)).toBe(true);
      expect(innerX).toBeLessThan(1e20);
    }
  });

  it.skipIf(!able)('renders finite glowing magnetar giant flare in hard X-rays without overflow', () => {
    const channels = channelsOf(HARD_XRAY_BANDS);
    if (!channels.ok) throw new Error('HARD_XRAY_BANDS invalid');
    const nsRadiusM = 12_000;
    const magSphere = {
      id: 'magnetar',
      position: [0, 0, 0] as [number, number, number],
      radiusM: nsRadiusM,
      temperatureK: 6e6,
      compact: {
        star: {
          kind: 'neutron star' as const,
          pole: 6e6,
          belt: 4e6,
          field: 5e14,
          lean: 0.35,
          leanAt: 0.9,
          caps: [],
          plasma: { size: 2.7, span: 0.62, core: 3.4e8, load: 2.5e5, soft: 0.085, halo: 0.6, wide: 0.26, thread: 1, back: 1.1, twist: 0.5, age: 8 },
        },
        seed: 7,
        day: 5.0,
        mass: 1.4 * solarMassKg,
        axes: [...AXES],
        still: [...AXES],
        since: 0n,
      },
    };
    const rec = starRecordFromSphere(magSphere, 'g>s>mag', 'g', 0n);
    const sight = lookSight([nsRadiusM * 9.5 * Math.sin(1.26) * Math.cos(1.75), nsRadiusM * 9.5 * Math.sin(1.26) * Math.sin(1.75), nsRadiusM * 9.5 * Math.cos(1.26)]);
    const w = 24, h = 16;
    const packed = packStars([{ record: rec, sight, emitterId: 1, laid: undefined }], { width: w, height: h, focalPx: 20 }, channels.value, new StarTableCache(), true);
    expect(packed.ok).toBe(true);
    if (!packed.ok) return;
    const hdrU32 = new Uint32Array(packed.value.headers.buffer);
    const flags = hdrU32[11]!;
    expect(flags & STAR_FLAG_NEUTRON).not.toBe(0);
    expect(starComposeCode()).toContain('ns_look');
    expect(starComposeUniformWords(packed.value)[2]).toBe(1);

    const cfgWords = new Uint32Array(8);
    const cfgFloats = new Float32Array(cfgWords.buffer);
    cfgWords[0] = w;
    cfgWords[1] = h;
    cfgWords[2] = hdrU32[30]!;
    cfgWords[3] = 0;
    cfgFloats[4] = packed.value.focalPx;
    cfgFloats[5] = packed.value.headers[44]!;
    cfgFloats[6] = packed.value.headers[45]!;
    cfgFloats[7] = packed.value.headers[46]!;

    const out = runNative(
      nativeNeutronWgsl(),
      [cfgWords, packed.value.headers, packed.value.tables, new Float32Array(w * h * 4)],
      w * h,
    );
    expect(out.length).toBe(w * h * 4);
    let finitePositive = 0;
    let nonFinite = 0;
    let peak = 0;
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const r = out[o]!, g = out[o + 1]!, b = out[o + 2]!;
      if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) nonFinite++;
      if (r > 0 || g > 0 || b > 0) finitePositive++;
      peak = Math.max(peak, r, g, b);
    }
    expect(nonFinite).toBe(0);
    expect(finitePositive).toBeGreaterThan(10);
    expect(peak).toBeGreaterThan(0);
  });

  it('computes CIE cone pulsar-web lines & synchrotron without suppressing unresolved pulsar emitterId', () => {
    const trait = {
      seed: 1,
      ageKy: 0.97,
      spinPowerW: 4.5e31,
      radiusPc: 1.7,
      axis: [-0.33879, -0.10941, -0.93448] as [number, number, number],
      stretch: 1.35,
      count: 130,
      split: 4,
      shockFrac: 0.082,
    };
    const rows = packPulsarWebRows(trait, EYE_BANDS, 0n);
    const lowR = rows[16]!, lowB = rows[18]!;
    const highG = rows[21]!;
    const windB = rows[26]!;
    expect(lowR).toBeGreaterThan(lowB * 10);
    expect(highG).toBeGreaterThan(0);
    expect(windB).toBeGreaterThan(0);
    expect(pulsarWebSeedBuffer(trait).count).toBe(130);

    const channels = channelsOf(EYE_BANDS);
    if (!channels.ok) throw new Error('EYE_BANDS invalid');
    const wb = daylightWhiteBalance(channels.value);
    expect(wb[0]).toBeGreaterThan(0.5);
    expect(wb[1]).toBeGreaterThan(0.5);
    expect(wb[2]).toBeGreaterThan(0.5);

    const scene = new LightScene({ width: 2, height: 2, focalPx: 100 }, EYE_BANDS, channels.value);
    const hits = new Float32Array(4 * 16);
    hits[0] = 1e16;
    hits[3] = 0;
    hits[4] = 1e-4;
    hits[12] = 1; hits[13] = 1; hits[14] = 1;
    mergeHitGrid(scene, { width: 2, height: 2, data: hits }, ['g>s>psr']);
    expect(scene.surfaceHits?.data[3]).toBe(0);
    expect(STAR_FLAG_PULSAR_WEB | STAR_FLAG_STAR_LIFE | STAR_FLAG_THREADS).toBeGreaterThan(0);
    expect(STAR_HEADER_VEC4S).toBe(16);
  });

  it('packs star-life cut and Petrova arc thread pass deterministically from record', () => {
    const channels = channelsOf({
      channels: [[[25.984, 1]], [[25.984, 1]], [[25.984, 1]]],
      widths: [0.5 / 25.984, 0.5 / 25.984, 0.5 / 25.984],
      z: 0,
    });
    if (!channels.ok) throw new Error('26um band invalid');
    const sunSphere = {
      id: 'sol',
      position: [0, 0, 0] as [number, number, number],
      radiusM: SUN_M,
      temperatureK: SUN_K,
      star: { seed: 12, day: 25.38 * DAY, gravity: 274, axes: [...AXES] },
    };
    const rec = starRecordFromSphere(sunSphere, 'g>s>sol', 'g', steps(100 * DAY), {
      starLife: {
        address: 'g>s>sol',
        moment: steps(100 * DAY),
        stage: 'bloom',
        coverMean: 0.36,
        ageYears: 41,
        rotationTurn01: 0,
        suitability: { suitable: true, imaginedEnabled: true, liftRatioEmpty: 1.0, reason: 'ok' },
        arc: {
          outboundCellsPerS: 1e24,
          inboundCellsPerS: 9e23,
          flightDurationS: 2.4 * DAY,
          petrovaPowerOutW: 1e22,
          petrovaPowerBackW: 8e21,
          shellTemperatureK: 370,
        },
        sourceWorld: { address: 'g>s>b', orbitAu: 0.7233, co2Bar: 90, n2Bar: 0.002 },
        origin: { originSeed: 77, outbreakIndex: 0 },
      } as never,
    });
    expect(rec.traits.starLife).toBeDefined();
    expect(rec.reachRadii).toBeGreaterThan(0.72 * astronomicalUnitM / SUN_M);
    const input: StarInput = { record: rec, sight: lookSight([0, -SUN_M * 9, SUN_M * 2]), emitterId: 1, laid: sunNow(sunSphere, steps(100 * DAY)) };
    const packed = packStars([input], { width: 160, height: 100, focalPx: 250 }, channels.value, new StarTableCache(), true);
    expect(packed.ok).toBe(true);
    if (!packed.ok) return;
    const flags = new Uint32Array(packed.value.headers.buffer)[11]!;
    expect(flags & STAR_FLAG_STAR_LIFE).not.toBe(0);
    expect(flags & STAR_FLAG_THREADS).not.toBe(0);
    expect(packed.value.threadPass?.kind).toBe('petrova');
    expect(packed.value.threadPass?.sets[0]!.points.length).toBeGreaterThan(1000);
    const packedCut = packed.value.headers[34]!;
    const expectedCut = cutFor(
      evenly(4000).map(pt => matField({ field: keptSurfaceField(), seed: 12, super: 0.043, hours: 0 }, { seed: MAT.seed, days: 0, rot: 0 }, pt, 0.02)),
      0.36,
      MAT.soft,
    );
    expect(Math.abs(packedCut - expectedCut)).toBeLessThan(0.6);
  });

  it.skipIf(!able)('keeps brown dwarf, carbon star ambient light, and supergiant veil in-gamut in CIE LMS and continuous across giant shell boundary', () => {
    const m = lookMatrix(6500);
    const toRgb = (lms: readonly [number, number, number]): [number, number, number] => [
      m[0]![0]! * lms[0] + m[0]![1]! * lms[1] + m[0]![2]! * lms[2],
      m[1]![0]! * lms[0] + m[1]![1]! * lms[1] + m[1]![2]! * lms[2],
      m[2]![0]! * lms[0] + m[2]![1]! * lms[1] + m[2]![2]! * lms[2],
    ];

    const brownHue = hueOf({ kind: 'brown', deep: 1550, top: 1285, bands: 8, lean: 0.24, leanAt: -1.75, oval: 0.33, aurora: 1 }, 1300, EYE_BANDS);
    const hotPlancks = [0, 1, 2].map(c => EYE_BANDS.channels[c]!.reduce((s, [um, w]) => s + w * radiance(1550, um, 0), 0));
    const brownRgb = toRgb([hotPlancks[0]! * brownHue[0], hotPlancks[1]! * brownHue[1], hotPlancks[2]! * brownHue[2]]);
    expect(brownRgb[0]).toBeGreaterThan(0);
    expect(brownRgb[1] / brownRgb[0]).toBeGreaterThan(0.22);
    expect(brownRgb[1]).toBeGreaterThanOrEqual(brownRgb[2]);

    const skyRgb = toRgb(bandAmbientStarlight(EYE_BANDS, 5800, 0.4));
    expect(skyRgb[0]).toBeGreaterThan(0);
    expect(skyRgb[1]).toBeGreaterThan(0);
    expect(skyRgb[2] / skyRgb[0]).toBeGreaterThan(0.7);
    const extLms = bandExtinction(EYE_BANDS, 1.5);
    expect(extLms[1] / extLms[0]).toBeLessThan(1.12);

    const giantSphere = {
      id: 'betel',
      position: [0, 0, 0] as [number, number, number],
      radiusM: 760 * SUN_M,
      temperatureK: 3600,
      star: { seed: 21, day: 1e7, gravity: 0.005, axes: [...AXES] },
    };
    const rows = giantRows(giantSphere, 0, v => [v[0]!, v[1]!, v[2]!], EYE_BANDS, { time: 0n });
    const probeWgsl = `
${latticeWgsl}
${noiseWgsl}
${cellsWgsl}
struct StarView { focal: f32, sun: u32, giant: u32, remnants: u32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, glow: vec3f, albedo: f32, id: u32, star: f32, at: vec2f, ahead: f32 }
@group(0) @binding(0) var<storage, read> tbl: array<vec4f>;
@group(0) @binding(1) var<storage, read> impact_r: array<f32>;
@group(0) @binding(2) var<storage, read_write> out_rgb: array<vec4f>;
var<private> view: StarView;
fn table_texel(_slot: u32, i: u32) -> vec4f { return tbl[i]; }
${rayStepWgsl}
${giantRayWgsl}
${giantIndexWgsl}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let p = impact_r[i];
  view = StarView(2000.0, 0u, 0u, 0u);
  let k = giant_row(3u); let l = giant_row(4u); let c = giant_row(5u);
  let ext = giant_row(GIANT_HEAT + GIANT_HEATS + 0u).rgb;
  let albedo = giant_row(GIANT_HEAT + GIANT_HEATS + 1u).rgb;
  let cool = giant_row(GIANT_HEAT + GIANT_HEATS + 2u).rgb;
  giant = GiantRow(k.x, k.y, k.z, k.w, l.x, l.y, l.z, l.w, c.x, c.y, c.z, c.w, ext, albedo, cool);
  giant_own = vec3f(${meanDiscRadianceNmgy(3600, EYE_BANDS).join(', ')}) * giant_row(6u).x;
  let res = giant_ray(vec3f(p, -9.0, 0.0), vec3f(0.0, 1.0, 0.0), 0.5, 0.002);
  out_rgb[i] = vec4f(res.light, res.hit);
}
`;
    const impacts = new Float32Array([0.0, 0.7, 1.40, 1.48, 2.0]);
    const out = runNative(probeWgsl, [rows, impacts, new Float32Array(impacts.length * 4)], impacts.length);
    const lumaAt = (idx: number) => out[4 * idx]! + out[4 * idx + 1]! + out[4 * idx + 2]!;
    const insideShell = lumaAt(2);
    const outsideShell = lumaAt(3);
    expect(insideShell).toBeGreaterThan(0);
    expect(outsideShell).toBeGreaterThan(0);
    expect(Math.abs(insideShell - outsideShell) / Math.max(insideShell, outsideShell)).toBeLessThan(0.45);
    const faceRgb = toRgb([out[0]!, out[1]!, out[2]!]);
    const veilRgb = toRgb([out[12]!, out[13]!, out[14]!]);
    expect(faceRgb[1] / faceRgb[0]).toBeGreaterThan(0.25);
    expect(veilRgb[1] / veilRgb[0]).toBeGreaterThan(0.25);
    expect(veilRgb[2]).toBeGreaterThanOrEqual(0);
  });

  it.skipIf(!able)('resolves EUV 17.1 nm chromospheric network and fine quiet-Sun detail at close-up scale', () => {
    const euv171: Bands = { channels: [[[0.0171, 1]], [[0.0171, 1]], [[0.0171, 1]]], widths: [0.05, 0.05, 0.05], z: 0 };
    const sunSphere = {
      id: 'sol',
      position: [0, 0, 0] as [number, number, number],
      radiusM: SUN_M,
      temperatureK: SUN_K,
      star: { seed: 3, day: 25.38 * DAY, gravity: 274, axes: [...AXES] },
    };
    const now = sunNow(sunSphere, 0n);
    const rows = packEuvCoronaRows(sunSphere, now, 0n, 0, v => [v[0]!, v[1]!, v[2]!], euv171);
    const adaptedCorona = coronaWgsl
      .replace(/@group\(0\)\s*@binding\(21\)\s*var\s+hole_seen\s*:\s*texture_2d<u32>;/g, '')
      .replace(/fn co_threads\(id: vec2u\) -> vec3f \{[^}]+\}/g, 'fn co_threads(id: vec2u) -> vec3f { return vec3f(0.0); }');
    const probeWgsl = `
${latticeWgsl}
${erfWgsl}
${noiseWgsl}
${cellsWgsl}
struct StarView { focal: f32, sun: u32, giant: u32, remnants: u32 }
struct Ball { dir: vec3f, dist: f32, radius: f32, glow: vec3f, albedo: f32, id: u32, star: f32, at: vec2f, ahead: f32 }
@group(0) @binding(0) var<storage, read> tbl: array<vec4f>;
@group(0) @binding(1) var<storage, read> pts: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out_val: array<f32>;
var<private> view: StarView;
fn table_texel(_slot: u32, i: u32) -> vec4f { return tbl[i]; }
${adaptedCorona}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  co_load();
  let p = pts[gid.x];
  let n = normalize(p.xyz);
  let bz = co_field(n);
  let q = co_quiet(n, p.w, bz);
  out_val[gid.x] = q.x;
}
`;
    const sampleCount = 64;
    const finePts = new Float32Array(sampleCount * 4);
    const coarsePts = new Float32Array(sampleCount * 4);
    for (let i = 0; i < sampleCount; i++) {
      const a = 0.0025 * (i - sampleCount / 2);
      const nx = Math.sin(a), ny = Math.cos(a) * Math.cos(0.15), nz = Math.sin(0.15);
      finePts.set([nx, ny, nz, 0.0004], 4 * i);
      coarsePts.set([nx, ny, nz, 0.015], 4 * i);
    }
    const fine = runNative(probeWgsl, [rows, finePts, new Float32Array(sampleCount)], sampleCount);
    const coarse = runNative(probeWgsl, [rows, coarsePts, new Float32Array(sampleCount)], sampleCount);
    const stepDiff = (arr: Float32Array) => {
      let s = 0;
      for (let i = 1; i < arr.length; i++) s += Math.abs(arr[i]! - arr[i - 1]!);
      return s / (arr.length - 1);
    };
    expect(stepDiff(fine)).toBeGreaterThan(stepDiff(coarse) * 1.15);
    expect(Array.from(fine).every(v => Number.isFinite(v) && v > 0)).toBe(true);
  });

  it('builds 3-scale Crab braided filament web with red/teal ionisation and suppresses optical lines in X-rays', () => {
    const trait = {
      seed: 1,
      ageKy: 0.97,
      spinPowerW: 4.5e31,
      radiusPc: 1.7,
      axis: [-0.33879, -0.10941, -0.93448] as [number, number, number],
      stretch: 1.35,
      count: 130,
      split: 4,
      shockFrac: 0.082,
    };
    const made = makePulsarWebThreads({ seed: trait.seed, stretch: trait.stretch, density: 0.4 });
    expect(made.threads.length).toBeGreaterThan(8 * WEB_ALONG * 500);
    let maxRed = 0, maxGreen = 0, maxZ = 0, minR = Infinity;
    for (let i = 0; i < made.threads.length; i += 8) {
      const x = made.threads[i]!, y = made.threads[i + 1]!, z = made.threads[i + 2]!;
      const w = made.threads[i + 3]!, r = made.threads[i + 4]!, g = made.threads[i + 5]!;
      expect(Number.isFinite(x) && Number.isFinite(w) && Number.isFinite(r) && Number.isFinite(g)).toBe(true);
      maxRed = Math.max(maxRed, r);
      maxGreen = Math.max(maxGreen, g);
      maxZ = Math.max(maxZ, Math.abs(z));
      minR = Math.min(minR, Math.hypot(x, y, z / trait.stretch));
    }
    expect(maxRed).toBeGreaterThan(0);
    expect(maxGreen).toBeGreaterThan(0);
    expect(maxZ).toBeGreaterThan(1.1);
    expect(minR).toBeLessThan(0.85);

    const rowsDiffuse = packPulsarWebRows(trait, EYE_BANDS, 0n, false, 0);
    const rowsWithThreads = packPulsarWebRows(trait, EYE_BANDS, 0n, true, 0);
    expect(rowsWithThreads[11]).toBeLessThan(2.0);
    expect(rowsWithThreads[16]!).toBeLessThan(rowsDiffuse[16]! * 0.25);
    expect(rowsDiffuse[16]!).toBeGreaterThan(rowsDiffuse[24]! * 0.15);

    const optPass = packPulsarWebThreadPass(trait, AXES, [0, -2e17, 0], v => [v[0]!, v[1]!, v[2]!], EYE_BANDS, 640, 480, 700, made, 0);
    expect(optPass).toBeDefined();
    expect(optPass?.kind).toBe('pulsar-web');
    expect(optPass?.scalePow2).toBeGreaterThan(10);

    const xrayPass = packPulsarWebThreadPass(trait, AXES, [0, -2e17, 0], v => [v[0]!, v[1]!, v[2]!], HARD_XRAY_BANDS, 640, 480, 700, made, glowLogShift(HARD_XRAY_BANDS));
    expect(xrayPass).toBeUndefined();
    const xrayRows = packPulsarWebRows(trait, HARD_XRAY_BANDS, 0n, false, glowLogShift(HARD_XRAY_BANDS));
    expect(xrayRows[16]).toBe(0);
    expect(xrayRows[32]!).toBeGreaterThan(0);
  });
});
