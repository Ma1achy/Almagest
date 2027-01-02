import { scheduler } from 'node:timers/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readPng, writePng } from '../../../../../tools/cli/png.mjs';
import { type Vector3 } from '../../../../../src/core/math/vec';
import { planckUm } from '../../../../../src/core/physics/light/planck';
import { skyBandsUm } from '../../../../../src/engine/render/light/sky/bands';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import type { AirCells } from '../../../../../src/kinds/land/planet/living/air/cells';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { BODIES } from '../../../../../src/makers/built/towns/wind/body';
import { WORLDS, type Planet } from '../../../../../src/makers/land/planet-sites/living/record';
import type { AirView } from '../../../../../src/universe/systems/air/gives';
import { valueOf } from '../../../names/value';
import { expose } from './exposure';
import { picturePath } from '../../../helpers/picture-path';
import { checkLabel, stampLabel } from './label';
import { drawAirFrameWgsl, drawAirRaysWgsl } from './native-air';

const radians = (degrees: number) => degrees * Math.PI / 180;
function direction(elevationDeg: number, azimuthDeg: number): Vector3 {
  const a = radians(azimuthDeg), e = radians(elevationDeg);
  return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

function fbm2(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * (2 * valueNoise(x * freq, y * freq, seed + o * 17) - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

interface ShotSpec {
  readonly heightM: number;
  readonly fov: number;
  readonly el: number;
  readonly az: number;
  readonly sun: number;
  readonly saz: number;
  readonly ev: number;
  readonly key?: number;
  readonly wb?: number;
  readonly glare?: number;
  readonly sat?: number;
  readonly stars?: number;
  readonly sea?: boolean;
  readonly coast?: boolean;
  readonly hills?: boolean;
  readonly ref?: string;
  readonly oxygenCdM2?: number;
  readonly night?: readonly [number, number, number, number];
}

// source: planet-air/draw.py and sky-light/scenes.rs, camera, solar geometry and exposure settings.
const shots: Record<string, ShotSpec> = {
  noon: { heightM: 60, fov: 65, el: 9, az: 56, sun: 55, saz: -50, ev: -0.2, sea: true, coast: true },
  sunset: { heightM: 60, fov: 65, el: 9, az: 56, sun: 0.4, saz: 38, ev: -0.3, sea: true, coast: true },
  dusk2: { heightM: 60, fov: 65, el: 9, az: 56, sun: -2, saz: 38, ev: 0, sea: true, coast: true },
  dusk4: { heightM: 60, fov: 65, el: 9, az: 56, sun: -4, saz: 38, ev: 0, sea: true, coast: true },
  dusk6: { heightM: 60, fov: 65, el: 9, az: 56, sun: -6, saz: 38, ev: -0.3, sea: true, coast: true, stars: 1, oxygenCdM2: 4.8e-5, night: [1e-6, 1.1e-6, 1.6e-6, 1.7e-6] },
  dusk10: { heightM: 60, fov: 65, el: 9, az: 56, sun: -10, saz: 38, ev: -0.8, sea: true, coast: true, stars: 1, oxygenCdM2: 4.8e-5, night: [1e-6, 1.1e-6, 1.6e-6, 1.7e-6] },
  night: { heightM: 120, fov: 70, el: 16, az: 172, sun: -19, saz: 8, ev: 0, key: 250, stars: 1, hills: true, night: [1e-6, 1.1e-6, 1.6e-6, 1.7e-6] },
  'limb-day': { heightM: 410000, fov: 50, el: -21, az: 0, sun: 38, saz: 70, ev: -0.35, sea: true },
  'limb-dusk': { heightM: 410000, fov: 14, el: -18.6, az: 0, sun: -21.5, saz: 4, ev: -2.2, sea: true, stars: 1, oxygenCdM2: 4.8e-5 },
  'mars-sunset': { heightM: 40, fov: 40, el: 6, az: 0, sun: 3, saz: 0, ev: -1.6, wb: 6000, hills: true },
  'red-dwarf-adapted': { heightM: 60, fov: 65, el: 9, az: 56, sun: 16, saz: 38, ev: 0, wb: 3000, sea: true, coast: true },
  'red-dwarf': { heightM: 60, fov: 65, el: 9, az: 56, sun: 16, saz: 38, ev: 0, wb: 5500, sea: true, coast: true },
  dust: { heightM: 120, fov: 60, el: 6, az: 172, sun: 25, saz: 140, ev: -0.5, hills: true },
  'titan-ground': { heightM: 30, fov: 65, el: 6, az: 0, sun: 35, saz: 0, ev: 0, wb: 6000, hills: true },
  halo: { heightM: 140, fov: 88, el: 20, az: 0, sun: 20, saz: 0, ev: -0.6, sea: true },
  glory: { heightM: 9500, fov: 16, el: -30, az: 180, sun: 30, saz: 0, ev: -0.6, glare: 0, sat: 1.5 },
  rainbow: { heightM: 120, fov: 88, el: 14, az: 172, sun: 14, saz: -8, ev: -0.2 },
  valley: { heightM: 120, fov: 58, el: -1.8, az: 75, sun: 10, saz: 75, ev: -0.05, ref: 'light-fog-sunward' },
  'fog-inside': { heightM: 84, fov: 64, el: 3.2, az: 70, sun: 9, saz: 70, ev: -0.15, ref: 'light-fog-inside' },
};

// source: Fulchignoni et al. 2005 (1467 hPa, 93.65 K); Tomasko et al. 2008 (tau 4.5 at 531 nm); Lemmon et al. 2015 (Mars tau 0.55); planet-air/air.py (clean Earth tau 0.03, desert dust tau 0.9).
const CLEAN_EARTH: Planet = { ...WORLDS.wet, gravity: 9.81, pressure: 101325, warmth: 288.15, water: 0.7, gases: { o2: 0.21, co2: 0.0004 }, haze: 0.03, hazeKind: 'clear' };
const TITAN: Planet = { ...WORLDS.thick, water: 0, gravity: 1.352, warmth: 93.65, pressure: 146700, gases: { ch4: 0.05 }, haze: 4.5, hazeKind: 'tar' };
const MARS: Planet = { ...WORLDS.dry, haze: 0.55 };
const DESERT_DUST: Planet = { ...WORLDS.wet, gravity: 9.81, haze: 0.9, hazeKind: 'dust' };
const DESERT_ABSORBS = [[0.38, 0.0085], [0.45, 0.0055], [0.55, 0.0028], [0.65, 0.0015], [0.72, 0.0012]] as const;

function oldAir() {
  const raw = readFileSync(new URL('../../../../fixtures/weather/whole-earth-air.bin', import.meta.url));
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
}

function setProfileAlbedo(profile: Float32Array, albedo: readonly [number, number, number, number]) {
  const bands = new Uint32Array(profile.buffer, profile.byteOffset, 1)[0]!;
  const start = 10 + 2 * bands;
  for (let i = 0; i < bands; i++) profile[start + i] = albedo[i % 4]!;
}

function coastalFloor(x: number, y: number, fx: number, fy: number, rx: number, ry: number): number {
  const along = x * fx + y * fy, across = x * rx + y * ry;
  const landMask = smooth(-6000, -16000, across) * smooth(12000, 22000, along) * smooth(44000, 28000, along);
  if (landMask <= 0) return 0;
  const range = 0.55 + 0.45 * fbm2(x / 8500, y / 8500, 4, 31);
  const ridges = 1 - Math.abs(fbm2(x / 3600, y / 3600, 4, 47));
  return Math.max(0, landMask * (480 + 820 * Math.max(0, range) + 600 * ridges * ridges));
}

function inlandFloor(x: number, y: number, fx: number, fy: number, scale: number, peakM: number, seed: number): number {
  const along = x * fx + y * fy;
  const distFade = smooth(2800, 9500, along);
  const waves = 0.55 + 0.45 * Math.sin(along / (scale * 0.58) + 1.1 * fbm2(x / (scale * 1.4), y / (scale * 1.4), 3, seed + 7));
  const base = 0.45 + 0.55 * fbm2(x / scale, y / scale, 4, seed);
  const ridge = 1 - Math.abs(fbm2(x / (scale * 0.42), y / (scale * 0.42), 4, seed + 19));
  return Math.max(0, distFade * peakM * (0.30 * Math.max(0, base) + 0.45 * ridge * ridge + 0.30 * waves));
}

function buildCells(name: string, spec: ShotSpec): AirCells {
  let width = 16, layers = 16, cellM = 4000, layerM = 1000;
  let ice = false, pristineIce = true, rain = false;
  let radiusUm: number | undefined, variance: number | undefined;
  const fx = Math.cos(radians(spec.az)), fy = Math.sin(radians(spec.az));
  const rx = Math.sin(radians(spec.az)), ry = -Math.cos(radians(spec.az));
  const taper = (x: number, y: number, half: number) => smooth(0.95, 0.76, Math.max(Math.abs(x), Math.abs(y)) / half);

  if (name === 'halo') {
    width = 80; layers = 12; cellM = 7000; layerM = 1000; ice = true; pristineIce = true;
  } else if (name === 'sunset' || name === 'dusk2' || name === 'dusk4') {
    width = 80; layers = 12; cellM = 2800; layerM = 1000; ice = true; pristineIce = false;
  } else if (name === 'glory') {
    // source: planet-air/phases.py, narrow stratus droplet spread for coloured glory rings.
    width = 48; layers = 8; cellM = 1200; layerM = 500; radiusUm = 8; variance = 0.015;
  } else if (name === 'rainbow') {
    width = 64; layers = 16; cellM = 500; layerM = 200; rain = true;
  } else if (name === 'valley' || name === 'fog-inside') {
    // source: sky-light/inputs.py, valley fog droplet distribution (r = 6 um, v = 0.10).
    width = 64; layers = 24; cellM = 95; layerM = 13; radiusUm = 6; variance = 0.10;
  } else if (spec.coast) {
    width = 64; layers = 8; cellM = 1200; layerM = 500;
  } else if (spec.hills) {
    width = 64; layers = 8; cellM = name === 'mars-sunset' || name === 'titan-ground' ? 600 : 550; layerM = 500;
  }

  const plane = width * width, volume = plane * layers, half = width * cellM / 2;
  const data = new Float32Array(plane + volume * 4);

  if (spec.coast) {
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const x = (i + 0.5 - width / 2) * cellM, y = (j + 0.5 - width / 2) * cellM;
      data[j * width + i] = coastalFloor(x, y, fx, fy, rx, ry) * taper(x, y, half);
    }
  } else if (spec.hills) {
    const scale = name === 'mars-sunset' || name === 'titan-ground' ? 3600 : 5200;
    const peakM = name === 'mars-sunset' ? 420 : name === 'titan-ground' ? 280 : name === 'dust' ? 820 : 980;
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const x = (i + 0.5 - width / 2) * cellM, y = (j + 0.5 - width / 2) * cellM;
      data[j * width + i] = inlandFloor(x, y, fx, fy, scale, peakM, 61) * taper(x, y, half);
    }
  }

  if (name === 'halo') {
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const x = (i + 0.5 - width / 2) * cellM, y = (j + 0.5 - width / 2) * cellM;
      const along = x * fx + y * fy, across = x * rx + y * ry;
      const cape = smooth(-35000, -75000, across) * smooth(30000, 65000, along) * 900;
      const shore = smooth(4000, -500, along) * (32 + 12 * (0.5 + 0.5 * fbm2(x / 6000, y / 6000, 3, 27)));
      data[j * width + i] = Math.max(shore, cape) * taper(x, y, half);
      const warp = 0.25 * fbm2(x / 46000, y / 46000, 3, 79);
      const u = (x * 0.85 + y * 0.52) / 38000 + warp, v = (y * 0.85 - x * 0.52) / 13000;
      const hair = fbm2(u, v, 4, 83);
      const veil = 0.24 + 0.76 * smooth(-0.35, 0.55, hair);
      data[plane + volume + 9 * plane + j * width + i] = 0.52 * veil * taper(x, y, half);
    }
  } else if (name === 'sunset' || name === 'dusk2' || name === 'dusk4') {
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const x = (i + 0.5 - width / 2) * cellM, y = (j + 0.5 - width / 2) * cellM;
      const warp = 0.55 * fbm2(x / 42000, y / 42000, 3, 51);
      const u = (x * 0.78 + y * 0.62) / 36000 + warp, v = (y * 0.78 - x * 0.62) / 9500;
      const big = fbm2(u * 0.55, v * 0.45, 3, 61);
      const hair = fbm2(u, v, 5, 73);
      const streak = smooth(0.08, 0.62, 0.50 * big + 0.72 * hair);
      data[plane + volume + 9 * plane + j * width + i] = 0.70 * streak * taper(x, y, half);
    }
  } else if (name === 'glory') {
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const x = (i + 0.5 - width / 2) * cellM, y = (j + 0.5 - width / 2) * cellM;
      const cell = 0.72 + 0.28 * fbm2(x / 3500, y / 3500, 4, 19);
      const fade = taper(x, y, half);
      for (let k = 4; k <= 5; k++) {
        const cap = k === 5 ? smooth(0.35, 0.85, cell) : 1;
        // source: planet-air/draw.py:39, optical depth ~ 4 stratus sheet for vivid glory rings.
        data[plane + k * plane + j * width + i] = 4.0 * cell * cap * fade;
      }
    }
  } else if (name === 'rainbow') {
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const x = (i + 0.5 - width / 2) * cellM, y = (j + 0.5 - width / 2) * cellM;
      const along = x * fx + y * fy, across = x * rx + y * ry;
      const nearHill = smooth(600, 3200, along) * (180 + 160 * (0.5 + 0.5 * fbm2(across / 2600, along / 2600, 4, 29)));
      const farRange = smooth(5500, 11000, along) * (340 + 420 * (1 - Math.abs(fbm2(across / 3200, along / 3200, 4, 37))));
      data[j * width + i] = Math.max(0, nearHill, farRange) * taper(x, y, half);
      const edge = 0.3 * fbm2(x / 2200, y / 2200, 3, 91);
      const shaft = smooth(1200, 3400, along + edge * 1400) * smooth(11200, 8200, along + edge * 1400) * taper(x, y, half);
      for (let k = 0; k < 12; k++) {
        const z = (k + 0.5) * layerM;
        data[plane + 3 * volume + k * plane + j * width + i] = 0.20 * shaft * smooth(2400, 1700, z);
      }
    }
  } else if (name === 'valley' || name === 'fog-inside') {
    const inside = name === 'fog-inside';
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const x = (i + 0.5 - width / 2) * cellM, y = (j + 0.5 - width / 2) * cellM;
      const along = x * fx + y * fy, across = x * rx + y * ry;
      const rough = 28 * fbm2(x / 650, y / 650, 4, 41);
      const fade = taper(x, y, half);
      let floor = 0;
      let fogTop = 0;
      if (!inside) {
        const ridgeLine = -220 + 180 * Math.sin(along / 900) + 120 * fbm2(x / 1100, y / 1100, 3, 19);
        const rightRidge = 500 * smooth(ridgeLine - 650, ridgeLine + 550, across) * (0.78 + 0.22 * fbm2(x / 950, y / 950, 3, 23));
        const saddleDip = 1 - 0.34 * smooth(600, 1700, along) * smooth(2800, 1900, along) * smooth(260, 1200, across);
        const leftRim = 440 * smooth(-1600, -2700, across) * (0.75 + 0.25 * fbm2(x / 1000, y / 1000, 3, 13));
        const backRange = 510 * smooth(1500, 2300, along) * (0.80 + 0.20 * fbm2(x / 850, y / 850, 3, 37));
        const perch = 460 * smooth(750, 160, Math.hypot(along, across - 160));
        floor = Math.max(20, perch, rightRidge * saddleDip, leftRim, backRange) + rough;
        const puff = Math.max(0, fbm2(x / 380, y / 380, 4, 53)) + 0.45 * Math.max(0, fbm2(x / 160, y / 160, 3, 67));
        fogTop = 335 + 88 * puff;
      } else {
        const leftSpur = 335 * smooth(-120, -1000, across) * smooth(1300, 260, along) * (0.78 + 0.22 * fbm2(x / 650, y / 650, 3, 17));
        const farRidges = 350 * smooth(1800, 2900, along) * (0.74 + 0.26 * fbm2(x / 800, y / 800, 3, 31));
        const perch = 185 * smooth(800, 150, Math.hypot(along, across));
        floor = Math.max(20, perch, leftSpur, farRidges) + rough;
        const puff = Math.max(0, fbm2(x / 340, y / 340, 4, 53)) + 0.50 * Math.max(0, fbm2(x / 145, y / 145, 3, 67));
        fogTop = 248 + 76 * puff;
      }
      data[j * width + i] = Math.max(0, floor) * fade;
      for (let k = 0; k < layers; k++) {
        const zAbs = floor + (k + 0.5) * layerM;
        const density = (inside ? 26 : 28) * smooth(fogTop + 10, fogTop - 16, zAbs) * fade;
        if (density > 0) data[plane + k * plane + j * width + i] = density;
      }
    }
  }
  return {
    width, layers, data, cellM, layerM, sea: Boolean(spec.sea), ice, pristineIce, rain,
    ...(radiusUm !== undefined && { radiusUm }),
    ...(variance !== undefined && { variance }),
  };
}

async function renderFrame(view: AirView, heightM: number, width: number, height: number, fov: number, forward: Vector3, right: Vector3, withTransmission: boolean) {
  await scheduler.yield();
  const focalPx = width / (2 * Math.tan(radians(fov / 2)));
  return drawAirFrameWgsl(valueOf(view.pack!()), [0, 0, heightM * 1e-3], width, height, focalPx, forward, right, withTransmission, true, true);
}

async function solvedShot(name: keyof typeof shots) {
  const spec = shots[name]!;
  const profile = oldAir();
  const redStar = name === 'red-dwarf' || name === 'red-dwarf-adapted';
  // source: planet-air/air.py, 3000 K star with equal bolometric flux; Mars 1.524 AU, Saturn/Titan 9.537 AU.
  const au = name === 'mars-sunset' ? 1.524 : name === 'titan-ground' ? 9.537 : 1;
  const radiusRad = profile[8]! * (redStar ? (5772 / 3000) ** 2 : 1 / au);
  const fluxWm2Um = redStar
    ? skyBandsUm.map(um => Math.PI * radiusRad ** 2 * planckUm(um, 3000))
    : [...profile.slice(26, 30)].map(v => v / (au * au));
  profile[8] = radiusRad;
  if (spec.oxygenCdM2) profile[9] = spec.oxygenCdM2;
  if (name === 'valley' || name === 'fog-inside') {
    // source: sky-light/scenes.rs:cover, dark wooded valley hillside albedo.
    setProfileAlbedo(profile, [0.024, 0.030, 0.052, 0.044]);
  } else if (name === 'rainbow') {
    // source: sky-light/scenes.rs:cover, sunlit green grassy hills under a rain shower.
    setProfileAlbedo(profile, [0.030, 0.042, 0.085, 0.072]);
  } else if (spec.coast || name === 'halo' || name === 'night') {
    // source: planet-air/src/view.rs:Mats, coastal forest/rock headland albedo.
    setProfileAlbedo(profile, [0.028, 0.036, 0.068, 0.058]);
  }
  const lamp = { id: 'star', radiusRad, eastNorthUp: direction(spec.sun, spec.saz), fluxWm2Um, reflected: false };
  let optical: Float32Array = profile;
  if (name === 'halo') {
    optical = skyProfile(CLEAN_EARTH, airMaterial(CLEAN_EARTH)!, { ...lamp, radiusM: 6371000, albedo: [0.024, 0.032, 0.058, 0.048], oxygenCdM2: 0 });
  } else if (name === 'mars-sunset') {
    optical = skyProfile(MARS, airMaterial(MARS)!, { ...lamp, radiusM: BODIES.mars!.R, albedo: [0.052, 0.068, 0.17, 0.27], oxygenCdM2: 0 });
  } else if (name === 'titan-ground') {
    optical = skyProfile(TITAN, airMaterial(TITAN)!, { ...lamp, radiusM: BODIES.titan!.R, albedo: [0.03, 0.05, 0.10, 0.14], oxygenCdM2: 0 });
  } else if (name === 'dust') {
    const base = airMaterial(DESERT_DUST)!;
    // source: Hansen & Travis 1974; planet-air/air.py desert dust (Hansen gamma r_eff = 1.4 um, v_eff = 0.6).
    const desertAir = { ...base, dust: { depth: 0.9, radiusUm: 1.4, variance: 0.6, index: 1.53, absorbs: DESERT_ABSORBS } };
    optical = skyProfile(DESERT_DUST, desertAir, { ...lamp, radiusM: 6371000, albedo: [0.05, 0.07, 0.11, 0.12], oxygenCdM2: 0 });
  }
  const cells = buildCells(name, spec);
  const view = valueOf(transport(valueOf(await transportProgram()), optical, [lamp], cells, spec.heightM, 11, spec.night));
  return { view, spec };
}

it.each(['sunset', 'dusk6', 'limb-day', 'mars-sunset', 'red-dwarf', 'titan-ground'])('checks four bands against solved %s rays', async name => {
  await scheduler.yield();
  const { view, spec } = await solvedShot(name);
  const directions = Float32Array.from([direction(spec.el, spec.az), direction(spec.el, spec.az + 180), direction(90, 0)].flat());
  const pixelRad = 2 * Math.tan(radians(spec.fov / 2)) / 1088;
  const reference = valueOf(view.rays(directions, pixelRad));
  const sample = drawAirRaysWgsl(valueOf(view.pack!()), [0, 0, spec.heightM * 1e-3], directions, pixelRad);
  for (const [i, expected] of reference.radianceWm2SrUm.entries()) {
    expect(Math.abs(sample.radiance[i]! - expected) / Math.max(Math.abs(expected), 1e-5)).toBeLessThan(2e-2);
    expect(Math.abs(sample.transmission[i]! - reference.transmission![i]!)).toBeLessThan(2e-3);
  }
}, 180000);

async function render(name: keyof typeof shots, width: number) {
  const { view, spec } = await solvedShot(name);
  const height = width * 9 / 16;
  const { rgb, transmission } = await renderFrame(view, spec.heightM, width, height, spec.fov, direction(spec.el, spec.az), direction(0, spec.az - 90), Boolean(spec.stars));
  expect(rgb.every(Number.isFinite)).toBe(true);
  expect(rgb.some(v => v > 0)).toBe(true);
  const pixels = expose(rgb, spec.ev, {
    width, height, fov: spec.fov, wb: spec.wb ?? 5500, glare: spec.glare ?? 1, sat: spec.sat ?? 1.18,
    key: spec.key, stars: spec.stars ?? 0, transmission,
  });
  if (width < 960) return;
  const refName = spec.ref ?? name;
  const folder = process.env.AIR_REFERENCE_PICTURES;
  const ref = folder && join(folder, refName + '.png');
  const round = process.env.AIR_ROUND;
  if (!ref || !existsSync(ref)) {
    stampLabel(pixels, width, height, checkLabel(name), 12, 12);
    writeCheck(name, width, height, pixels);
    if (round) writeCheck(round + '-' + name, width, height, pixels);
    return;
  }
  const old = readPng(ref);
  const pair = new Uint8Array(6 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = (Math.floor(y * old.h / height) * old.w + Math.floor(x * old.w / width)) * old.ch;
      pair.set(old.data.subarray(k, k + 3), (2 * width * y + x) * 3);
    }
    pair.set(pixels.subarray(3 * y * width, 3 * (y + 1) * width), (2 * y + 1) * width * 3);
  }
  stampLabel(pair, 2 * width, height, 'OLD - ' + refName, 12, 12);
  stampLabel(pair, 2 * width, height, checkLabel(name), width + 12, 12);
  writeCheck('OLD-' + name, 2 * width, height, pair);
  if (round) writeCheck(round + '-' + name, width * 2, height, pair);
}

function writeCheck(name: string, width: number, height: number, pixels: Uint8Array): void {
  const file = picturePath('CHECK-' + name + '.png');
  if (file) writePng(file, width, height, pixels);
}

it('reserves page comparisons for the engine camera', () => {
  expect(checkLabel('noon')).toBe('CHECK - noon');
});

it('projects the old four-band transport over a camera field', async () => {
  await scheduler.yield();
  const names = process.env.AIR_PICTURES;
  if (!names) return render('noon', 32);
  for (const name of Object.keys(shots)) {
    if (names === 'all' || names.split(',').includes(name)) await render(name, 1088);
  }
}, 3600000);
