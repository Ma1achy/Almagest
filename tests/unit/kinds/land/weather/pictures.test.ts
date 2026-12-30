import { scheduler } from 'node:timers/promises';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readPng, writePng } from '../../../../../tools/cli/png.mjs';
import { type Vector3 } from '../../../../../src/core/math/vec';
import { planckUm } from '../../../../../src/core/physics/light/planck';
import { skyPicture } from '../../../../../src/engine/render/volume/air/picture';
import { skyBandsUm } from '../../../../../src/engine/render/light/sky/bands';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { BODIES } from '../../../../../src/makers/built/towns/wind/body';
import { WORLDS, type Planet } from '../../../../../src/makers/land/planet-sites/living/record';
import { valueOf } from '../../../names/value';
import { expose } from './exposure';
import { stampLabel } from './label';

const radians = (degrees: number) => degrees * Math.PI / 180;
function direction(elevationDeg: number, azimuthDeg: number): Vector3 {
  const a = radians(azimuthDeg), e = radians(elevationDeg);
  return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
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
  readonly sea?: boolean;
  readonly ref?: string;
  readonly oxygenCdM2?: number;
  readonly night?: readonly [number, number, number, number];
}

// source: planet-air/draw.py and sky-light/scenes.rs, camera, solar geometry and exposure settings.
const shots: Record<string, ShotSpec> = {
  noon: { heightM: 60, fov: 65, el: 9, az: 56, sun: 55, saz: -50, ev: -0.2, sea: true },
  sunset: { heightM: 60, fov: 65, el: 9, az: 56, sun: 0.4, saz: 38, ev: -0.3, sea: true },
  dusk2: { heightM: 60, fov: 65, el: 9, az: 56, sun: -2, saz: 38, ev: 0, sea: true },
  dusk4: { heightM: 60, fov: 65, el: 9, az: 56, sun: -4, saz: 38, ev: 0, sea: true },
  dusk6: { heightM: 60, fov: 65, el: 9, az: 56, sun: -6, saz: 38, ev: -0.3, sea: true, oxygenCdM2: 4.8e-5, night: [1e-6, 1.1e-6, 1.6e-6, 1.7e-6] },
  dusk10: { heightM: 60, fov: 65, el: 9, az: 56, sun: -10, saz: 38, ev: -0.8, sea: true, oxygenCdM2: 4.8e-5, night: [1e-6, 1.1e-6, 1.6e-6, 1.7e-6] },
  night: { heightM: 120, fov: 70, el: 16, az: 172, sun: -19, saz: 8, ev: 0, key: 250, oxygenCdM2: 4.8e-5, night: [1e-6, 1.1e-6, 1.6e-6, 1.7e-6] },
  'limb-day': { heightM: 410000, fov: 50, el: -21, az: 0, sun: 38, saz: 70, ev: -0.35, sea: true },
  'limb-dusk': { heightM: 410000, fov: 14, el: -18.6, az: 0, sun: -21.5, saz: 4, ev: -2.2, sea: true, oxygenCdM2: 4.8e-5 },
  'mars-sunset': { heightM: 40, fov: 40, el: 6, az: 0, sun: 3, saz: 0, ev: -1.6, wb: 6000 },
  'red-dwarf-adapted': { heightM: 60, fov: 65, el: 9, az: 56, sun: 16, saz: 38, ev: 0, wb: 3000, sea: true },
  'red-dwarf': { heightM: 60, fov: 65, el: 9, az: 56, sun: 16, saz: 38, ev: 0, wb: 5500, sea: true },
  dust: { heightM: 120, fov: 60, el: 6, az: 172, sun: 25, saz: 140, ev: -0.5 },
  'titan-ground': { heightM: 30, fov: 65, el: 6, az: 0, sun: 35, saz: 0, ev: 0, wb: 6000 },
  halo: { heightM: 120, fov: 88, el: 20, az: 0, sun: 20, saz: 0, ev: -0.6, sea: true },
  glory: { heightM: 9500, fov: 16, el: -30, az: 180, sun: 30, saz: 0, ev: -0.6, glare: 0, sat: 1.5 },
  rainbow: { heightM: 120, fov: 88, el: 14, az: 172, sun: 14, saz: -8, ev: -0.2 },
  valley: { heightM: 110, fov: 64, el: 3, az: 70, sun: 9, saz: 70, ev: -0.2, ref: 'light-fog-sunward' },
};

// source: Fulchignoni et al. 2005 (1467 hPa, 93.65 K); Tomasko et al. 2008 (tau 4.5 at 531 nm); Lemmon et al. 2015 (Mars tau 0.55).
const TITAN: Planet = { ...WORLDS.thick, water: 0, gravity: 1.352, warmth: 93.65, pressure: 146700, gases: { ch4: 0.05 }, haze: 4.5, hazeKind: 'tar' };
const MARS: Planet = { ...WORLDS.dry, haze: 0.55 };
const DESERT_DUST: Planet = { ...WORLDS.wet, haze: 0.9, hazeKind: 'dust' };

function oldAir() {
  const raw = readFileSync(new URL('../../../../fixtures/weather/whole-earth-air.bin', import.meta.url));
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
}

function buildCells(name: string, spec: ShotSpec) {
  const side = 16, plane = side * side, volume = plane * side;
  const data = new Float32Array(plane + volume * 4);
  let cellM = 4000, layerM = 1000, ice = false, rain = false;
  const taper = (x: number, y: number, half: number) => smooth(0.94, 0.70, Math.max(Math.abs(x), Math.abs(y)) / half);
  if (name === 'halo') {
    cellM = 28000;
    const half = side * cellM / 2;
    ice = true;
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = (i + 0.5 - side / 2) * cellM, y = (j + 0.5 - side / 2) * cellM;
      const wisp = 0.75 + 0.25 * Math.sin(x / 36000 + y / 60000) * Math.cos(y / 28000);
      data[plane + volume + 9 * plane + j * side + i] = 0.55 * wisp * taper(x, y, half);
    }
  } else if (name === 'sunset' || name === 'dusk2' || name === 'dusk4') {
    cellM = 24000;
    const half = side * cellM / 2;
    ice = true;
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = (i + 0.5 - side / 2) * cellM, y = (j + 0.5 - side / 2) * cellM;
      const streak = Math.max(0, 0.5 + 0.5 * Math.sin(x / 30000 + y / 44000));
      data[plane + volume + 9 * plane + j * side + i] = 0.22 * streak * taper(x, y, half);
    }
  } else if (name === 'glory') {
    const half = side * cellM / 2;
    for (let k = 2; k <= 3; k++) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = (i + 0.5 - side / 2) * cellM, y = (j + 0.5 - side / 2) * cellM;
      data[plane + k * plane + j * side + i] = 6 * taper(x, y, half);
    }
  } else if (name === 'rainbow') {
    cellM = 1500;
    layerM = 200;
    rain = true;
    const half = side * cellM / 2;
    const fx = Math.cos(radians(spec.az)), fy = Math.sin(radians(spec.az));
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = (i + 0.5 - side / 2) * cellM, y = (j + 0.5 - side / 2) * cellM;
      const along = x * fx + y * fy, across = -x * fy + y * fx;
      const hill = smooth(1200, 7500, along) * (160 + 110 * Math.sin(across / 2200) * Math.cos(along / 2600));
      data[j * side + i] = Math.max(0, hill);
      const shaft = smooth(1000, 2600, along) * smooth(10500, 7800, along) * taper(x, y, half);
      for (let k = 0; k < 12; k++) {
        const z = (k + 0.5) * layerM;
        data[plane + 3 * volume + k * plane + j * side + i] = 0.22 * shaft * smooth(2400, 1700, z);
      }
    }
  } else if (name === 'valley') {
    cellM = 800;
    layerM = 50;
    const half = side * cellM / 2;
    const fx = Math.cos(radians(spec.az)), fy = Math.sin(radians(spec.az));
    const rx = Math.sin(radians(spec.az)), ry = -Math.cos(radians(spec.az));
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = (i + 0.5 - side / 2) * cellM, y = (j + 0.5 - side / 2) * cellM;
      const along = x * fx + y * fy, across = x * rx + y * ry;
      const nearRidge = 420 * smooth(1400, -400, along) * smooth(-2800, 400, across);
      const rightFlank = 390 * smooth(-400, 1900, across) * (0.75 + 0.25 * Math.sin(along / 1200));
      const farRidge = 460 * smooth(3200, 5400, along) * (0.8 + 0.2 * Math.cos(across / 1400));
      const floor = Math.max(40, nearRidge, rightFlank, farRidge) + 25 * Math.sin(x / 700) * Math.cos(y / 650);
      data[j * side + i] = floor;
      const fogTop = 340 + 25 * Math.sin(x / 900) * Math.cos(y / 800);
      const fade = taper(x, y, half);
      for (let k = 0; k < side; k++) {
        const zAbs = floor + (k + 0.5) * layerM;
        const density = 14 * smooth(fogTop + 30, fogTop - 55, zAbs) * fade;
        if (density > 0) data[plane + k * plane + j * side + i] = density;
      }
    }
  }
  return { width: side, data, cellM, layerM, sea: Boolean(spec.sea), ice, rain };
}

async function render(name: keyof typeof shots, width: number) {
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
  const lamp = { id: 'star', radiusRad, eastNorthUp: direction(spec.sun, spec.saz), fluxWm2Um, reflected: false };
  let optical: Float32Array = profile;
  if (name === 'mars-sunset') {
    optical = skyProfile(MARS, airMaterial(MARS)!, { ...lamp, radiusM: BODIES.mars!.R, albedo: [0.052, 0.068, 0.17, 0.27], oxygenCdM2: 0 });
  } else if (name === 'titan-ground') {
    optical = skyProfile(TITAN, airMaterial(TITAN)!, { ...lamp, radiusM: BODIES.titan!.R, albedo: [0.03, 0.05, 0.10, 0.14], oxygenCdM2: 0 });
  } else if (name === 'dust') {
    optical = skyProfile(DESERT_DUST, airMaterial(DESERT_DUST)!, { ...lamp, radiusM: 6371000, albedo: [0.05, 0.07, 0.11, 0.12], oxygenCdM2: 0 });
  }
  const cells = buildCells(name, spec);
  const view = valueOf(transport(valueOf(await transportProgram()), optical, [lamp], cells, spec.heightM, 11, spec.night));
  const height = width * 9 / 16;
  const rgb = valueOf(await skyPicture(view, { width, height, focalPx: width / (2 * Math.tan(radians(spec.fov / 2))),
    forward: direction(spec.el, spec.az), right: direction(0, spec.az - 90) }, () => scheduler.yield()));
  expect(rgb.every(Number.isFinite)).toBe(true);
  expect(rgb.some(v => v > 0)).toBe(true);
  const pixels = expose(rgb, spec.ev, { width, height, fov: spec.fov, wb: spec.wb ?? 5500, glare: spec.glare ?? 1, sat: spec.sat ?? 1.18, key: spec.key });
  if (width < 960) return;
  const refName = spec.ref ?? name;
  const ref = '.job/older/pictures/' + refName + '.png';
  const round = process.env.AIR_ROUND;
  if (!existsSync(ref)) {
    stampLabel(pixels, width, height, 'NEW - ' + name, 12, 12);
    writePng('.job/rounds/NEW-' + name + '.png', width, height, pixels);
    if (round) writePng('.job/rounds/' + round + '-' + name + '.png', width, height, pixels);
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
  stampLabel(pair, 2 * width, height, 'NEW - ' + name, width + 12, 12);
  writePng('.job/rounds/OLD-NEW-' + name + '.png', 2 * width, height, pair);
  if (round) writePng('.job/rounds/' + round + '-' + name + '.png', 2 * width, height, pair);
}

it('projects the old four-band transport over a camera field', async () => {
  await scheduler.yield();
  const names = process.env.AIR_PICTURES || (existsSync('.job/render-pictures.txt') ? readFileSync('.job/render-pictures.txt', 'utf8').trim() : '');
  if (!names) return render('noon', 32);
  for (const name of Object.keys(shots)) {
    if (names === 'all' || names.split(',').includes(name)) await render(name, 1088);
  }
}, 3600000);
