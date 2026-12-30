// source: planet-land-2/planet-surfaces/{worlds,pages,colour,materials,air,views,sheets}.ts
import { CELLS, STORE, direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { AIR } from '../../../../../src/makers/land/surfaces/air';
import { Colour } from '../../../../../src/makers/land/surfaces/colour';
import { crustT } from '../../../../../src/makers/land/surfaces/heat';
import { SPECTRA, SIGMA, VISIBLE, eye, planck, sample as sampleSpectrum, type Material } from '../../../../../src/makers/land/surfaces/materials';
import { CHANNELS, HEIGHT_CHANNELS, Patch, landOf, type Out } from '../../../../../src/makers/land/surfaces/relief/height';
import { waterColour } from '../../../../../src/makers/land/surfaces/sea';
import { FIELDS, WORLD_FIELDS, WORLDS, macro, prepare, type Kind, type World } from '../../../../../src/makers/land/surfaces/worlds';
import { SIDE, type Map2 } from '../../../../../src/makers/land/terrain/relief/surface';
import { Store } from '../../../../../src/makers/land/terrain/relief/store';
import { crust as lavaCrust, plain as lavaPlain } from '../../../../../src/makers/land/terrain/relief/detail/lavafield';
import { Rand, add, clamp, cross, dot, fromSector, mad, scale, sector, faceU, faceV, unit } from '../../../../../src/makers/land/surfaces/core';
import type { LocalSample } from './bounds';
import type { GroundCamera, GroundWorldRecord, Rgb } from './records';
import { packGroundSceneData } from './scene-data';

const DEG = Math.PI / 180;
// source: Bruneton & Neyret 2008 / CIE sRGB effective wavelengths (um) for spectral Rayleigh/Mie atmosphere projection
const BAND_UM: readonly [number, number, number] = [0.650, 0.535, 0.440];

export interface PlanetPose {
  readonly kind: Kind;
  readonly anchor: Vec3;
  readonly aboveM: number;
  readonly azDeg: number;
  readonly elDeg: number;
  readonly fovDeg: number;
  readonly sunAzDeg: number;
  readonly sunElDeg: number;
  readonly exposure: number;
  readonly sunOverride?: Vec3;
  readonly filmMode?: 'photo' | 'aces';
  readonly whiteBalance?: number;
}

export interface PlanetSurfaceView {
  readonly world: GroundWorldRecord;
  readonly surfaceWorld: World;
  readonly pose: PlanetPose;
  readonly cameraFor: (widthPx: number, heightPx: number, altOverrideM?: number, pitchOverrideDeg?: number) => GroundCamera;
  readonly sample: (xM: number, yM: number, texelM?: number) => LocalSample;
  readonly samplePage: (ox: number, oy: number, cellM: number) => readonly LocalSample[];
  readonly sphereSample: (dir: readonly [number, number, number], texelM?: number) => LocalSample;
  readonly sampleSpherePage: (face: number, lv: number, i: number, j: number, widthM: number) => readonly LocalSample[];
  readonly buildSceneData: (eyeAltAboveSeaM?: number) => Float32Array<ArrayBuffer>;
}

const latlon = (latDeg: number, lonDeg: number): Vec3 => [
  Math.cos(latDeg * DEG) * Math.cos(lonDeg * DEG),
  Math.cos(latDeg * DEG) * Math.sin(lonDeg * DEG),
  Math.sin(latDeg * DEG),
];

export const planetPointAt = (lonDeg: number, latDeg: number): Vec3 => latlon(latDeg, lonDeg);

function eastAt(u: Vec3): Vec3 {
  return unit([-u[1], u[0], 1e-9]) as Vec3;
}

export function headingAt(u: Vec3, azDeg: number, elDeg: number): Vec3 {
  const e = eastAt(u);
  const n = cross(u, e);
  const a = azDeg * DEG;
  const b = elDeg * DEG;
  return unit(add(add(scale(e, Math.sin(a) * Math.cos(b)), scale(n, Math.cos(a) * Math.cos(b))), scale(u, Math.sin(b)))) as Vec3;
}

function findBestSite(
  kind: Kind,
  score: (m: Float64Array, u: Vec3, near: (dM: number, azDeg: number) => Float64Array) => number,
  tries = 6000,
  seed = 11,
): Vec3 {
  const w = prepare(WORLDS[kind]);
  const r = new Rand(seed);
  let best = -1e30;
  let picked: Vec3 = [0, 0, 1];
  const m = new Float64Array(FIELDS);
  const q = new Float64Array(FIELDS);
  for (let i = 0; i < tries; i++) {
    const u = r.dir() as Vec3;
    macro(w, u, m);
    const s = score(m, u, (dM, azDeg) => {
      macro(w, unit(mad(u, headingAt(u, azDeg, 0), dM / w.R)), q);
      return q;
    });
    if (s > best) {
      best = s;
      picked = u;
    }
  }
  return picked;
}

const colourCache = new WeakMap<World, Colour>();

function attachLandStore(w: World, cacheDir?: string): void {
  prepare(w);
  if (w.sea && (w.climate?.ocean ?? 1) < 0.99 && cacheDir) {
    const land = landOf(w);
    if (!land.store) land.store = new Store(cacheDir, 'earth-like');
  }
}

function getColour(w: World): Colour {
  let c = colourCache.get(w);
  if (c) return c;
  const star = w.star;
  const solid = star.flux / (SIGMA * star.T ** 4);
  const one = (um: number) => planck(um, star.T) * solid;
  const mat = eye(one);
  const n = VISIBLE.length;
  const projectSpectrum = (fn: (um: number) => number): Float64Array => {
    const out = new Float64Array(3);
    for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const um = VISIBLE[i]!;
        sum += mat[j * n + i]! * one(um) * fn(um);
      }
      out[j] = clamp(sum, 0.002, 0.99);
    }
    return out;
  };
  const mats: Partial<Record<Material, Float64Array>> = {};
  for (const key of Object.keys(SPECTRA) as Material[]) {
    mats[key] = projectSpectrum(um => sampleSpectrum(SPECTRA[key], um));
  }
  const waters = [0.05, 0.4, 3].map(pig => projectSpectrum(um => waterColour(um, pig, 1e4, 0)));
  c = new Colour(w, 3, mats, waters);
  colourCache.set(w, c);
  return c;
}

export function cameraFromFov(
  eyeM: Vec3,
  forward: Vec3,
  upHint: Vec3,
  widthPx: number,
  heightPx: number,
  vFovDeg: number,
): GroundCamera {
  const fl = Math.hypot(forward[0], forward[1], forward[2]) || 1;
  const fwd: Vec3 = [forward[0] / fl, forward[1] / fl, forward[2] / fl];
  const rx = fwd[1] * upHint[2] - fwd[2] * upHint[1];
  const ry = fwd[2] * upHint[0] - fwd[0] * upHint[2];
  const rz = fwd[0] * upHint[1] - fwd[1] * upHint[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  const right: Vec3 = [rx / rl, ry / rl, rz / rl];
  const dx = fwd[1] * right[2] - fwd[2] * right[1];
  const dy = fwd[2] * right[0] - fwd[0] * right[2];
  const dz = fwd[0] * right[1] - fwd[1] * right[0];
  const dl = Math.hypot(dx, dy, dz) || 1;
  const down: Vec3 = [dx / dl, dy / dl, dz / dl];
  const focalPx = (heightPx * 0.5) / Math.tan(vFovDeg * 0.5 * DEG);
  return { eyeM, right, down, forward: fwd, focalPx, widthPx, heightPx, nearM: 0.05 };
}

function buildRecordForPlanet(
  w: World,
  sunLocal: Vec3,
  exposure: number,
): GroundWorldRecord {
  const air = AIR[w.kind];
  const hasAir = !!air;
  const isHotCrust = w.star.flux > 1e4;
  const isDustyAir = !!air && air.ssa(BAND_UM[2]) < 0.72;
  const isIceShell = !!w.craters?.ice;
  const isAirless = !hasAir && !isHotCrust;
  const rayleighPerM: Rgb = air
    ? [
        air.ray * (0.55 / BAND_UM[0]) ** 4.09,
        air.ray * (0.55 / BAND_UM[1]) ** 4.09,
        air.ray * (0.55 / BAND_UM[2]) ** 4.09,
      ]
    : [0, 0, 0];
  const miePerM: Rgb = air
    ? [
        air.mie * (0.55 / BAND_UM[0]) ** air.mieSlope * air.ssa(BAND_UM[0]),
        air.mie * (0.55 / BAND_UM[1]) ** air.mieSlope * air.ssa(BAND_UM[1]),
        air.mie * (0.55 / BAND_UM[2]) ** air.mieSlope * air.ssa(BAND_UM[2]),
      ]
    : [0, 0, 0];
  const stoneRgbA: Rgb = isDustyAir ? [0.11, 0.09, 0.07] : isIceShell ? [0.78, 0.84, 0.90] : [0.24, 0.23, 0.21];
  const stoneRgbB: Rgb = isDustyAir ? [0.18, 0.12, 0.08] : isIceShell ? [0.62, 0.72, 0.82] : [0.14, 0.135, 0.125];
  const bounce: Rgb = isDustyAir ? [0.26, 0.15, 0.08] : w.sea ? [0.22, 0.23, 0.21] : isIceShell ? [0.45, 0.48, 0.52] : [0.12, 0.12, 0.12];

  return {
    seed: w.seed,
    radiusM: 0,
    gravityMS2: w.g,
    globalLowM: w.bottom,
    globalHighM: w.top,
    maxSteep: 2.4,
    windDir: [1, 0, 0],
    windSpeedMS: w.wind,
    gullyAmpM: 0,
    clodAmpM: 0,
    hapkeSurge: isDustyAir ? 0.9 : isIceShell ? 0.5 : isAirless ? 1.6 : 0,
    hapkeWidth: isDustyAir ? 0.07 : isIceShell ? 0.02 : isAirless ? 0.06 : 0,
    light: {
      sunDir: sunLocal,
      sunRadiusRad: w.star.radius,
      sunFlux: [1.0, 1.0, 1.0],
      exposure,
      skyZenith: isDustyAir ? [0.045, 0.030, 0.018] : hasAir ? [0.012, 0.042, 0.14] : [0, 0, 0],
      skyHorizon: isDustyAir ? [0.15, 0.095, 0.055] : hasAir ? [0.11, 0.18, 0.28] : [0, 0, 0],
      airScaleM: air?.hr ?? 0,
      hazeExtPerM: air?.mie ?? 0,
      hazeScaleM: air?.hm ?? 1000,
      rayleighPerM,
      miePerM,
      mieG: air?.g ?? 0.72,
      bounceTint: bounce,
      cirrus: 0,
      airlessHapke: isAirless,
    },
    rock: {
      bedThickM: isDustyAir ? 1.2 : 3.2,
      bedStepM: isHotCrust ? 0 : 0.12,
      dip: [0.05, 0.03],
      jointSpanM: 12,
      jointDepthM: isHotCrust ? 0 : 0.14,
      scarShare: 0.30,
      overhangMaxM: isHotCrust ? 0 : 0.22,
      slopeStart: 0.95,
      slopeFull: 1.55,
      columnSpanM: 0,
      slotCut: 0,
      weatheredRgb: stoneRgbA,
      freshRgb: stoneRgbB,
      stainRgb: [0.05, 0.05, 0.05],
      secondaryRgb: stoneRgbB,
      roughRock: isHotCrust ? 0.52 : 0.72,
      roughFresh: 0.58,
      rustShare: isDustyAir ? 0.45 : 0.12,
      lichenShare: 0,
    },
    cover: {
      soilRgb: stoneRgbA,
      soilRough: 0.76,
      screeRgb: stoneRgbB,
      screeSlopeStart: 0.55,
      sandRgb: [0.38, 0.27, 0.16],
      rippleAmpM: 0,
      rippleWaveM: 0.15,
      slipSlope: 0.65,
      duneShare: 0,
      sandRough: 0.60,
      snowRgb: [0.92, 0.94, 0.96],
      snowCover: 0,
      snowlineM: 90000,
      snowHollowBias: 0,
      sunCupM: 0,
      snowRough: 0.30,
      iceShare: 0,
      iceRgb: [0.45, 0.62, 0.76],
      iceRough: 0.22,
      turfRgb: [0.18, 0.15, 0.08],
      turfGreenRgb: [0.06, 0.09, 0.035],
      turfCover: 0,
      tussockHeightM: 0,
      lavaCover: isHotCrust ? 0.95 : 0,
      lavaTempK: isHotCrust ? 1280 : 0,
      crackSpanM: 1.5,
      ropeAmpM: isHotCrust ? 0.028 : 0,
      waterLevelM: -1e9,
      wetBandM: 0,
      flowSpeedMS: 0.5,
      waterRgb: [0.018, 0.048, 0.068],
      waterRough: 0.045,
    },
    stones: {
      density: isHotCrust ? 0 : isIceShell ? 0.15 : 0.72,
      midSizeM: isDustyAir ? 0.09 : 0.14,
      roundness: w.sea ? 0.14 : 0.06,
      bankStrength: hasAir ? 0.75 : 0.35,
      colorA: stoneRgbA,
      colorB: stoneRgbB,
      sinkMean: 0.32,
      ochreShare: isDustyAir ? 0.18 : 0.05,
    },
  };
}

export function rockShareFromSlope(tan: number, ice: number, sandShare: number): number {
  const sandMask = 1 - clamp((clamp(sandShare, 0, 1) - 0.15) / 0.30, 0, 1);
  return clamp((tan - 0.95) / 0.55, 0, 1) * (1 - clamp(ice, 0, 1) * 0.85) * sandMask;
}

export function openPlanetSurfaceView(pose: PlanetPose, cacheDir?: string): PlanetSurfaceView {
  const w = prepare(WORLDS[pose.kind]);
  attachLandStore(w, cacheDir);
  const col = getColour(w);
  const R = w.R;
  const isHotCrust = w.star.flux > 1e4;
  const u0 = unit(pose.anchor) as Vec3;
  const east = eastAt(u0);
  const north = cross(u0, east) as Vec3;

  const sunWorld = pose.sunOverride ?? (isHotCrust ? w.axis as Vec3 : headingAt(u0, pose.sunAzDeg, pose.sunElDeg));
  const sunLocal: Vec3 = unit([dot(sunWorld, east), dot(sunWorld, north), dot(sunWorld, u0)]) as Vec3;
  const worldRecord = buildRecordForPlanet(w, sunLocal, pose.exposure);

  const mScratch = new Float64Array(FIELDS);
  const outScratch: Out = { h: 0, c: new Float64Array(CHANNELS) };
  const albScratch = new Float64Array(3);

  const decodeSample = (
    d: Vec3,
    hRaw: number,
    tan: number,
    ch: Float64Array,
    texelM: number,
    curvedHeightM: number,
  ): LocalSample => {
    const isOcean = w.sea && hRaw <= 0;
    const hSurf = isOcean ? 0 : hRaw;
    const pSurf: Vec3 = [d[0] * (R + hSurf), d[1] * (R + hSurf), d[2] * (R + hSurf)];
    albScratch.fill(0);
    const info = col.ground(pSurf, d, hSurf, isOcean ? 0 : tan, ch, texelM, albScratch);

    let r = albScratch[0]!;
    let g = albScratch[1]!;
    let b = albScratch[2]!;
    let waterDepthM = 0;
    let snow = 0;
    let ice = 0;
    let wet = 0;
    let turf = 0;
    let glowK = 0;
    let rubble = clamp(ch[HEIGHT_CHANNELS.stone]!, 0, 1);
    const sandShare = clamp(ch[HEIGHT_CHANNELS.d]!, 0, 1);

    if (isOcean) {
      const deep = Math.min(-hRaw, 10);
      waterDepthM = Math.max(deep, 0.4);
      wet = 1;
      const shallow = Math.exp(-deep * 0.25);
      r = 0.015 + 0.045 * shallow;
      g = 0.048 + 0.075 * shallow;
      b = 0.088 + 0.080 * shallow;
      rubble = 0;
    } else if (w.sea) {
      const riverShare = clamp(ch[HEIGHT_CHANNELS.c]!, 0, 1);
      waterDepthM = riverShare * 2.5;
      wet = riverShare;
      ice = clamp(ch[HEIGHT_CHANNELS.ice]!, 0, 1);
      const tC = ch[HEIGHT_CHANNELS.a]! - 273.15 - 0.0065 * Math.max(hSurf, 0);
      snow = clamp(ice * 0.7 + (tC < -3.5 ? clamp((-3.5 - tC) / 5, 0, 1) * clamp((1.05 - tan) / 0.45, 0, 1) : 0), 0, 1);
      const rain = ch[HEIGHT_CHANNELS.b]! * (0.72 + 0.9 * clamp(ch[HEIGHT_CHANNELS.damp]!, 0, 1));
      const grow = clamp((tC + 3) / 8, 0, 1);
      const soft = 1 - clamp((tan - 0.62) / 0.38, 0, 1);
      turf = clamp(soft * grow * clamp((rain - 0.12) / 0.18, 0, 1) * (1 - sandShare) * (1 - snow) * (1 - ice) * (1 - riverShare), 0, 1);
      if (sandShare > 0.25) rubble = 0;
    } else if (w.craters?.ice) {
      ice = clamp(1 - ch[HEIGHT_CHANNELS.a]! * 0.85, 0.1, 1);
    } else if (isHotCrust) {
      const ageLog = ch[HEIGHT_CHANNELS.c]!;
      const melt = clamp(ch[HEIGHT_CHANNELS.b]!, 0, 1);
      const tBase = ch[HEIGHT_CHANNELS.a]!;
      if (ageLog < 4.5 && melt > 0.01) {
        const tHot = crustT(10 ** -3.3, tBase);
        const tCrust = crustT(10 ** ageLog, tBase);
        const tRaw = tCrust + (tHot - tCrust) * Math.min(1, melt * 3);
        const fluxRatio = Math.max(w.star.flux / 1361, 1);
        const invT = 1 / Math.max(tRaw, 300) + (0.61 / 14387.77) * Math.log(fluxRatio);
        const tEq = 1 / invT;
        glowK = tEq > 600 ? Math.min(tEq, 2000) : 0;
      }
      rubble = 0;
    }

    const lostSlope2 = clamp(ch[HEIGHT_CHANNELS.slope]!, 0, 0.5);
    const extraRough = Math.sqrt(clamp(info.rough + lostSlope2 * 0.25, 0.02, 0.85));
    return {
      heightM: curvedHeightM,
      lostSlope2,
      scree: clamp(ch[HEIGHT_CHANNELS.fresh]!, 0, 1),
      turf,
      snow,
      wet,
      rock: rockShareFromSlope(tan, ice, sandShare),
      runoff: 0,
      waterDepthM,
      rubble,
      albedoRgb: [r, g, b],
      albedoWeight: 1,
      extraRough,
      ice,
      skyAo: 1,
      glowK,
    };
  };

  const localDirAndDrop = (xM: number, yM: number): { d: Vec3; r2: number } => {
    const r2 = xM * xM + yM * yM;
    const drop = r2 / (R + Math.sqrt(Math.max(R * R - r2, 1)));
    const wx = u0[0] * (R - drop) + east[0] * xM + north[0] * yM;
    const wy = u0[1] * (R - drop) + east[1] * xM + north[1] * yM;
    const wz = u0[2] * (R - drop) + east[2] * xM + north[2] * yM;
    const wl = Math.hypot(wx, wy, wz) || 1;
    return { d: [wx / wl, wy / wl, wz / wl], r2 };
  };

  const curvedHeight = (hSurf: number, r2: number): number => {
    const rh = R + hSurf;
    return hSurf - r2 / (rh + Math.sqrt(Math.max(rh * rh - r2, 1)));
  };

  // source: planet-land-2/planet-surfaces/pages.ts, Catmull-Rom weights for seam-free macro interpolation
  const cubicWeights = (t: number): readonly [number, number, number, number] => {
    const t2 = t * t;
    const t3 = t2 * t;
    return [
      -0.5 * t3 + t2 - 0.5 * t,
      1.5 * t3 - 2.5 * t2 + 1,
      -1.5 * t3 + 2 * t2 + 0.5 * t,
      0.5 * t3 - 0.5 * t2,
    ];
  };

  const samplePage = (ox: number, oy: number, cellM: number): readonly LocalSample[] => {
    const spanM = cellM * CELLS;
    const { d: mid } = localDirAndDrop(ox + 0.5 * spanM, oy + 0.5 * spanM);
    const radM = Math.max(spanM * 1.12, cellM * 16);
    const patch = new Patch(w, [mid[0] * R, mid[1] * R, mid[2] * R], radM, cellM * 1.15);

    const n = STORE * STORE;
    const dirs: Vec3[] = new Array(n);
    const r2s = new Float64Array(n);
    const rawH = new Float64Array(n);
    const surfH = new Float64Array(n);
    const chAll = new Float64Array(n * CHANNELS);

    const coarse = spanM > R / 160;
    const gm = 8;
    const gSide = gm + 4;
    const stepCells = CELLS / gm;
    const mGrid = coarse ? null : new Float64Array(gSide * gSide * FIELDS);
    if (mGrid) {
      for (let gy = 0; gy < gSide; gy++) {
        const yM = oy + (gy - 2) * stepCells * cellM;
        for (let gx = 0; gx < gSide; gx++) {
          const xM = ox + (gx - 2) * stepCells * cellM;
          const { d } = localDirAndDrop(xM, yM);
          macro(w, d, mGrid, (gy * gSide + gx) * FIELDS);
        }
      }
    }

    const outScratch2: Out = { h: 0, c: new Float64Array(CHANNELS) };
    for (let sy = 0; sy < STORE; sy++) {
      const yM = oy + (sy - 1) * cellM;
      for (let sx = 0; sx < STORE; sx++) {
        const xM = ox + (sx - 1) * cellM;
        const k = sy * STORE + sx;
        const { d, r2 } = localDirAndDrop(xM, yM);
        dirs[k] = d;
        r2s[k] = r2;
        if (mGrid) {
          const u = ((sx - 1) * gm) / CELLS + 2;
          const v = ((sy - 1) * gm) / CELLS + 2;
          const ix = clamp(Math.floor(u), 1, gSide - 3);
          const iy = clamp(Math.floor(v), 1, gSide - 3);
          const wx = cubicWeights(u - ix);
          const wy = cubicWeights(v - iy);
          mScratch.fill(0);
          for (let q = 0; q < 4; q++) {
            const rowOff = (iy + q - 1) * gSide;
            for (let p = 0; p < 4; p++) {
              const wt = wx[p]! * wy[q]!;
              const off = (rowOff + ix + p - 1) * FIELDS;
              for (let f = 0; f < FIELDS; f++) mScratch[f]! += wt * mGrid[off + f]!;
            }
          }
          for (let f = 1; f < FIELDS; f++) if (f !== 2 && !(f === 5 && w.kind === 'moon') && mScratch[f]! < 0) mScratch[f] = 0;
          if (mScratch[6]! > 1) mScratch[6] = 1;
          if (mScratch[7]! > 1) mScratch[7] = 1;
          if (mScratch[5]! > 1) mScratch[5] = 1;
        } else {
          macro(w, d, mScratch);
        }
        patch.at(d, mScratch, outScratch);
        let hEval = outScratch.h;
        // source: Nyquist box prefilter over texel cell prevents sharp diagonal dune slip faces from aliasing on coarser grids
        if (cellM > 1.2 && cellM < 65 && mScratch[WORLD_FIELDS.sand]! > 0.15) {
          const subOff = 0.28 * cellM;
          let hSum = 0;
          for (const oySub of [-subOff, subOff]) {
            for (const oxSub of [-subOff, subOff]) {
              const { d: dSub } = localDirAndDrop(xM + oxSub, yM + oySub);
              patch.at(dSub, mScratch, outScratch2);
              hSum += outScratch2.h;
            }
          }
          hEval = 0.25 * hSum;
        }
        rawH[k] = hEval;
        surfH[k] = w.sea && hEval <= 0 ? 0 : hEval;
        chAll.set(outScratch.c, k * CHANNELS);
      }
    }

    const out: LocalSample[] = new Array(n);
    const chView = new Float64Array(CHANNELS);
    const inv2 = 0.5 / Math.max(cellM, 1e-4);
    for (let sy = 0; sy < STORE; sy++) {
      const y0 = Math.max(sy - 1, 0);
      const y1 = Math.min(sy + 1, STORE - 1);
      const dyScale = 1 / Math.max((y1 - y0) * cellM, 1e-4);
      for (let sx = 0; sx < STORE; sx++) {
        const x0 = Math.max(sx - 1, 0);
        const x1 = Math.min(sx + 1, STORE - 1);
        const dxScale = 1 / Math.max((x1 - x0) * cellM, 1e-4);
        const k = sy * STORE + sx;
        const gx = (surfH[sy * STORE + x1]! - surfH[sy * STORE + x0]!) * dxScale;
        const gy = (surfH[y1 * STORE + sx]! - surfH[y0 * STORE + sx]!) * dyScale;
        const tan = Math.hypot(gx, gy);
        void inv2;
        for (let c = 0; c < CHANNELS; c++) chView[c] = chAll[k * CHANNELS + c]!;
        out[k] = decodeSample(dirs[k]!, rawH[k]!, tan, chView, cellM, curvedHeight(surfH[k]!, r2s[k]!));
      }
    }
    return out;
  };

  const sampleSpherePage = (face: number, lv: number, i: number, j: number, widthM: number): readonly LocalSample[] => {
    const mid = direction(face, nodeAt(lv, i * CELLS + CELLS / 2), nodeAt(lv, j * CELLS + CELLS / 2)) as Vec3;
    const radM = Math.max(widthM * CELLS * 0.9, widthM * 14);
    const patch = new Patch(w, [mid[0] * R, mid[1] * R, mid[2] * R], radM, widthM * 1.6);
    const n = STORE * STORE;
    const dirs: Vec3[] = new Array(n);
    const rawH = new Float64Array(n);
    const surfH = new Float64Array(n);
    const chAll = new Float64Array(n * CHANNELS);

    for (let sy = 0; sy < STORE; sy++) {
      for (let sx = 0; sx < STORE; sx++) {
        const k = sy * STORE + sx;
        const d = direction(face, nodeAt(lv, i * CELLS + sx - 1), nodeAt(lv, j * CELLS + sy - 1)) as Vec3;
        dirs[k] = d;
        macro(w, d, mScratch);
        patch.at(d, mScratch, outScratch);
        rawH[k] = outScratch.h;
        surfH[k] = w.sea && outScratch.h <= 0 ? 0 : outScratch.h;
        chAll.set(outScratch.c, k * CHANNELS);
      }
    }

    const out: LocalSample[] = new Array(n);
    const chView = new Float64Array(CHANNELS);
    for (let sy = 0; sy < STORE; sy++) {
      const y0 = Math.max(sy - 1, 0);
      const y1 = Math.min(sy + 1, STORE - 1);
      const dyScale = 1 / Math.max((y1 - y0) * widthM, 1e-4);
      for (let sx = 0; sx < STORE; sx++) {
        const x0 = Math.max(sx - 1, 0);
        const x1 = Math.min(sx + 1, STORE - 1);
        const dxScale = 1 / Math.max((x1 - x0) * widthM, 1e-4);
        const k = sy * STORE + sx;
        const gx = (surfH[sy * STORE + x1]! - surfH[sy * STORE + x0]!) * dxScale;
        const gy = (surfH[y1 * STORE + sx]! - surfH[y0 * STORE + sx]!) * dyScale;
        const tan = Math.hypot(gx, gy);
        for (let c = 0; c < CHANNELS; c++) chView[c] = chAll[k * CHANNELS + c]!;
        out[k] = decodeSample(dirs[k]!, rawH[k]!, tan, chView, widthM, surfH[k]!);
      }
    }
    return out;
  };

  const patchCache = new Map<number, { mid: Vec3; rad: number; patch: Patch }>();
  const getSinglePatch = (d: Vec3, texelM: number): Patch => {
    const bucket = Math.round(Math.log2(Math.max(texelM, 1e-3)));
    const cached = patchCache.get(bucket);
    if (cached) {
      const dist = Math.hypot(d[0] - cached.mid[0], d[1] - cached.mid[1], d[2] - cached.mid[2]) * R;
      if (dist <= cached.rad * 0.8) return cached.patch;
    }
    const rad = Math.max(texelM * 32, 4);
    const patch = new Patch(w, [d[0] * R, d[1] * R, d[2] * R], rad, texelM * 1.6);
    patchCache.set(bucket, { mid: d, rad, patch });
    return patch;
  };

  const sample = (xM: number, yM: number, texelM = 1.0): LocalSample => {
    const { d, r2 } = localDirAndDrop(xM, yM);
    macro(w, d, mScratch);
    getSinglePatch(d, texelM).at(d, mScratch, outScratch);
    const hSurf = w.sea && outScratch.h <= 0 ? 0 : outScratch.h;
    return decodeSample(d, outScratch.h, 0, outScratch.c, texelM, curvedHeight(hSurf, r2));
  };

  const sphereSample = (dir: readonly [number, number, number], texelM = R / 128): LocalSample => {
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const d: Vec3 = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
    macro(w, d, mScratch);
    getSinglePatch(d, texelM).at(d, mScratch, outScratch);
    const hSurf = w.sea && outScratch.h <= 0 ? 0 : outScratch.h;
    return decodeSample(d, outScratch.h, 0, outScratch.c, texelM, hSurf);
  };

  const originSample = sample(0, 0, Math.max(pose.aboveM / 300, 0.05));
  const groundAtOrigin = Math.max(originSample.heightM, w.sea ? 0 : -1e9);

  const cameraFor = (widthPx: number, heightPx: number, altOverrideM?: number, pitchOverrideDeg?: number): GroundCamera => {
    const above = altOverrideM ?? pose.aboveM;
    const pitch = (pitchOverrideDeg ?? pose.elDeg) * DEG;
    const az = pose.azDeg * DEG;
    const fwd: Vec3 = [Math.sin(az) * Math.cos(pitch), Math.cos(az) * Math.cos(pitch), Math.sin(pitch)];
    return cameraFromFov([0, 0, groundAtOrigin + above], fwd, [0, 0, 1], widthPx, heightPx, pose.fovDeg);
  };

  const buildSceneData = (eyeAltAboveSeaM?: number): Float32Array<ArrayBuffer> => {
    const air = AIR[w.kind];
    if (!air) {
      return packGroundSceneData(worldRecord, {
        filmMode: pose.filmMode ?? 'aces',
        filmGain: pose.exposure,
        whiteBalance: pose.whiteBalance ?? 0,
      });
    }
    const mieSeaRgb: Rgb = [
      air.mie * (0.55 / BAND_UM[0]) ** air.mieSlope * air.ssa(BAND_UM[0]),
      air.mie * (0.55 / BAND_UM[1]) ** air.mieSlope * air.ssa(BAND_UM[1]),
      air.mie * (0.55 / BAND_UM[2]) ** air.mieSlope * air.ssa(BAND_UM[2]),
    ];
    const mieAbsRgb: Rgb = [
      air.mie * (0.55 / BAND_UM[0]) ** air.mieSlope * (1 - air.ssa(BAND_UM[0])),
      air.mie * (0.55 / BAND_UM[1]) ** air.mieSlope * (1 - air.ssa(BAND_UM[1])),
      air.mie * (0.55 / BAND_UM[2]) ** air.mieSlope * (1 - air.ssa(BAND_UM[2])),
    ];
    const skyAltM = Math.max(eyeAltAboveSeaM ?? (groundAtOrigin + pose.aboveM), 0);
    return packGroundSceneData(worldRecord, {
      airAltM: 0,
      skyAltM,
      groundAltM: Math.max(groundAtOrigin, 0),
      filmMode: pose.filmMode ?? 'aces',
      filmGain: pose.exposure,
      whiteBalance: pose.whiteBalance ?? 0,
      mieSeaRgb,
      mieAbsRgb,
      ozoneScale: air.ozone / 1.9e-6,
      groundAlbedo: air.ground,
    });
  };

  return { world: worldRecord, surfaceWorld: w, pose, cameraFor, sample, samplePage, sphereSample, sampleSpherePage, buildSceneData };
}

// source: planet-land-2/planet-surfaces/sheets.ts (erg, byRiver, onCrust, plain, chaosEdge, highland) & draw.ts metered 0.6/p95 exposure
export function findEarthErgPose(): PlanetPose {
  const anchor = findBestSite('earth', (m, _u, near) => m[WORLD_FIELDS.sand]! + near(2e4, 0)[WORLD_FIELDS.sand]! + near(2e4, 90)[WORLD_FIELDS.sand]!, 6000);
  return { kind: 'earth', anchor, aboveM: 190, azDeg: 35, elDeg: -9, fovDeg: 50, sunAzDeg: 285, sunElDeg: 15, exposure: 11.0, filmMode: 'aces', whiteBalance: 0 };
}

export function findEarthGlacierPose(): PlanetPose {
  return { kind: 'earth', anchor: planetPointAt(-4.43, -37.395), aboveM: 900, azDeg: 309, elDeg: -11, fovDeg: 55, sunAzDeg: 30, sunElDeg: 28, exposure: 3.7, filmMode: 'aces', whiteBalance: 0 };
}

export function findEarthRiverPose(cacheDir?: string): PlanetPose {
  const w = prepare(WORLDS.earth);
  const land = landOf(w);
  if (cacheDir && !land.store) land.store = new Store(cacheDir, 'earth-like');
  const put = (m: Map2, idx: number): Vec3 => fromSector(m.f, m.u0 + (idx % SIDE) * m.step, m.v0 + ((idx / SIDE) | 0) * m.step) as Vec3;
  const trunk = (m: Map2, d: Vec3, rad: number): number => {
    sector(d);
    const X = Math.round((faceU() - m.u0) / m.step);
    const Y = Math.round((faceV() - m.v0) / m.step);
    let b = Y * SIDE + X;
    for (let y = -rad; y <= rad; y++) {
      for (let x = -rad; x <= rad; x++) {
        const xx = X + x, yy = Y + y, idx = yy * SIDE + xx;
        if (xx > 100 && yy > 100 && xx < SIDE - 100 && yy < SIDE - 100 && m.h[idx]! > 3 && m.A[idx]! > m.A[b]!) b = idx;
      }
    }
    return b;
  };
  const mapOf = (d: Vec3, level: number): Map2 => {
    const f = sector(d), k = 2 ** level / 2;
    return land.map(level, f, Math.floor((faceU() + 1) * k), Math.floor((faceV() + 1) * k));
  };
  let d = planetPointAt(175.9, -21.16);
  let m = mapOf(d, 6);
  let idx = trunk(m, d, 80);
  d = put(m, idx);
  m = mapOf(d, 9);
  idx = trunk(m, d, 170);
  const up = new Map<number, number>();
  for (let c = 0; c < m.rec.length; c++) {
    const r = m.rec[c]!;
    if (r !== c && (up.get(r) === undefined || m.A[c]! > m.A[up.get(r)!]!)) up.set(r, c);
  }
  let a = idx, z = idx;
  for (let k = 0; k < 45; k++) a = up.get(a) ?? a;
  for (let k = 0; k < 45; k++) z = m.rec[z]!;
  const p = put(m, a), q = put(m, z);
  const n = headingAt(p, 0, 0), e = headingAt(p, 90, 0);
  const v: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const azDeg = Math.atan2(dot(v, e), dot(v, n)) / DEG;
  return { kind: 'earth', anchor: p, aboveM: 1100, azDeg, elDeg: -15, fovDeg: 55, sunAzDeg: azDeg + 105, sunElDeg: 27, exposure: 11.0, filmMode: 'aces', whiteBalance: 0 };
}

export function findLavaCrustPose(): PlanetPose {
  const u0 = findBestSite('lava', m => (m[WORLD_FIELDS.T]! > 1230 && m[WORLD_FIELDS.T]! < 1290 && m[WORLD_FIELDS.flood]! < 0.02 ? 1 : -2) - 2 * m[WORLD_FIELDS.relief]!, 6000);
  const R = WORLDS.lava.R;
  const read = (u: Vec3) => {
    sector(u);
    lavaPlain(faceU() * R, faceV() * R, 0.3, 30 + 185);
    return { ropy: lavaCrust.ropy, slab: lavaCrust.slab, block: lavaCrust.block };
  };
  const go = (u: Vec3, az: number, distM: number): Vec3 => {
    const h = headingAt(u, az, 0);
    return unit([u[0] + h[0] * distM / R, u[1] + h[1] * distM / R, u[2] + h[2] * distM / R]) as Vec3;
  };
  let best = -9;
  let anchor = u0;
  let azDeg = 90;
  for (let i = 0; i < 700; i++) {
    const u = go(u0, (i * 137.508) % 360, 14 * Math.sqrt(i));
    if (read(u).ropy < 0.9) continue;
    for (let az = 0; az < 360; az += 30) {
      let s = 0;
      for (const [l, k] of [[4, 'ropy'], [8, 'ropy'], [16, 'slab'], [26, 'slab'], [40, 'block'], [60, 'block']] as const) {
        for (const t of [-14, 0, 14]) s += read(go(u, az + t, l))[k] / 18;
      }
      const h = headingAt(u, az, 0);
      s -= 0.25 * Math.abs(h[0]);
      if (s > best) {
        best = s;
        anchor = u;
        azDeg = az;
      }
    }
  }
  return { kind: 'lava', anchor, aboveM: 2.6, azDeg, elDeg: -10, fovDeg: 58, sunAzDeg: 0, sunElDeg: 0, exposure: 18.0, filmMode: 'aces', whiteBalance: 0 };
}

export function findMarsPlainPose(): PlanetPose {
  const anchor = findBestSite('mars', (m, _u, near) =>
    (m[WORLD_FIELDS.sand]! > 0.35 && m[WORLD_FIELDS.sand]! < 0.6 ? 1 : 0)
    + (m[WORLD_FIELDS.aux]! < 0.01 && m[WORLD_FIELDS.flood]! < 0.01 ? 1 : 0)
    + (m[WORLD_FIELDS.relief]! < 0.05 ? 1 : 0)
    + near(2e4, 0)[WORLD_FIELDS.sand]! * 0.3, 4000);
  return { kind: 'mars', anchor, aboveM: 2.2, azDeg: 40, elDeg: -7, fovDeg: 60, sunAzDeg: 320, sunElDeg: 20, exposure: 8.5, filmMode: 'aces', whiteBalance: 0 };
}

export function findIceChaosPose(): PlanetPose {
  const anchor = findBestSite('ice', (m, _u, near) =>
    (m[WORLD_FIELDS.aux]! < 0.05 ? 1 : 0) + near(2e4, 0)[WORLD_FIELDS.aux]! + near(4e4, 0)[WORLD_FIELDS.aux]!, 4000);
  return { kind: 'ice', anchor, aboveM: 25, azDeg: 0, elDeg: -8, fovDeg: 60, sunAzDeg: 285, sunElDeg: 14, exposure: 1.85, filmMode: 'aces', whiteBalance: 0 };
}

export function findMoonHighlandPose(): PlanetPose {
  const anchor = findBestSite('moon', (m, u) => m[WORLD_FIELDS.relief]! + (Math.abs(u[2]) < 0.6 ? 0.5 : 0), 40);
  return { kind: 'moon', anchor, aboveM: 2.2, azDeg: 0, elDeg: -7, fovDeg: 60, sunAzDeg: 285, sunElDeg: 14, exposure: 12.0, filmMode: 'aces', whiteBalance: 0 };
}
