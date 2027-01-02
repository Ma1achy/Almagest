import { expect, it } from 'vitest';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import { vacuumView } from '../../../../../src/engine/render/volume/air/vacuum';
import { dropPhase } from '../../../../../src/engine/render/light/sky/drops';
import { skyLighting } from '../../../../../src/engine/render/light/sky/lamps';
import { airOf, WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { gasScaleM } from '../../../../../src/core/physics/matter/gas-scale';
import { airLevels } from '../../../../../src/core/physics/matter/weather/air-column';
import { fallOf } from '../../../../../src/makers/land/planet-sites/living/column';
import { WATER_VAPOUR } from '../../../../../src/core/physics/matter/vapour';

it('resolves gas density and dispersion from the world at the four retained wavelengths', () => {
  const boundary = { radiusM: 6371000, radiusRad: 0.00465, fluxWm2Um: [1, 2, 3, 4], albedo: [0.1, 0.1, 0.1, 0.1], oxygenCdM2: 0 };
  const profile = skyProfile(WORLDS.wet, { ...airOf(WORLDS.wet)!, temperatureK: 288.15 }, boundary);
  const dry = skyProfile(WORLDS.dry, airOf(WORLDS.dry)!, boundary);
  expect(profile.every(Number.isFinite)).toBe(true);
  expect(profile.slice(10, 14)).toEqual(Float32Array.from([0.429, 0.473, 0.561, 0.627]));
  // source: Bodhaine et al. 1999, n - 1 at 550 nm. The shared molecular cross sections are estimates.
  expect(Math.abs(profile[24]! / 0.000277 - 1)).toBeLessThan(0.03);
  expect(profile[22]).toBeGreaterThan(profile[25]!);
  expect(dry[24]).toBeLessThan(profile[24]! / 50);
  expect(profile[26]).toBe(1);
  // the air grows colder with height, so its top twelve scale heights up is thinner than in an air of one warmth
  const air = { ...airOf(WORLDS.wet)!, temperatureK: 288.15 }, scaleM = gasScaleM(air, WORLDS.wet.gravity);
  expect(profile[26 + 511]).toBeCloseTo(airLevels(air.pressurePa, scaleM, fallOf(WORLDS.wet))(12 * scaleM).density, 8);
  expect(profile[26 + 511]).toBeLessThan(Math.exp(-12));
});

it('resolves the water glory and smooths it over the star disc', () => {
  const sizes = { radiusUm: 9, variance: 0.06, samples: 32, refractiveIndex: WATER_VAPOUR.refractiveIndex };
  const narrow = dropPhase(sizes, 0.001), broad = dropPhase(sizes, 0.04);
  expect(narrow.every(Number.isFinite)).toBe(true);
  expect(narrow.at(-1)).toBeGreaterThan(narrow.at(-17)!);
  expect(narrow.at(-1)).toBeGreaterThan(broad.at(-1)!);
});

it('lets a long picture report between rows without changing any sampled ray', async () => {
  const { skyPicture } = await import('../../../../../src/engine/render/volume/air/picture');
  const { succeeded } = await import('../../../../../src/core/result');
  const sky = { sweeps: 1, residual: 0 };
  const view = { sky, cells: sky, lamps: [], bandsUm: [], bandToRgb: [],
    volume: { radiusM: 1, topM: 0 }, surface: { albedo: [], directWm2Um: [], skyWm2Um: [] }, emission: { oxygenCdM2: 0, nightWm2SrUm: [] },
    rays: (xyz: Float32Array) => succeeded({ radianceWm2SrUm: new Float32Array([...xyz, 1]) }) };
  const camera = { width: 1, height: 3, focalPx: 1, forward: [0, 1, 0], right: [1, 0, 0] } as const;
  let turns = 0;
  const asked = { ...camera, forward: [...camera.forward] as [number, number, number], right: [...camera.right] as [number, number, number] };
  const result = await skyPicture(view, asked, async () => { turns++; });
  expect(turns).toBe(3);
  expect(result).toEqual(await skyPicture(view, asked));
  expect(result.ok).toBe(true);
});

it('builds profiles for thin air, gas giants, thick CO2 and sulphur worlds', () => {
  const boundary = { radiusM: 6371000, radiusRad: 0.00465, fluxWm2Um: [1600, 1900, 1800, 1600], albedo: [0.1, 0.1, 0.1, 0.1], oxygenCdM2: 0 };
  const thinWorld = { ...WORLDS.dry, pressure: 20, haze: 0.05 };
  expect(airOf(thinWorld)).toBeUndefined();
  const thinAir = airMaterial(thinWorld);
  expect(thinAir).toBeDefined();
  const thinProfile = skyProfile(thinWorld, thinAir!, boundary);
  expect(thinProfile.every(Number.isFinite)).toBe(true);
  expect(new Uint32Array(thinProfile.buffer, 0, 6)[5]).toBe(44);

  expect(airOf(WORLDS.giant)).toBeUndefined();
  const giantAir = airMaterial(WORLDS.giant);
  expect(giantAir).toBeDefined();
  const giantProfile = skyProfile(WORLDS.giant, giantAir!, { ...boundary, radiusM: 58232000 });
  expect(giantProfile.every(Number.isFinite)).toBe(true);
  expect(new Uint32Array(giantProfile.buffer, 0, 6)[5]).toBe(80);
  expect(giantProfile[7]).toBeGreaterThan(250000);

  const thickProfile = skyProfile(WORLDS.thick, airMaterial(WORLDS.thick)!, boundary);
  expect(new Uint32Array(thickProfile.buffer, 0, 6)[5]).toBe(80);

  const sulphurWorld = { ...WORLDS.thick, pressure: 2e5, gases: { co2: 0.9, so2: 0.1 }, haze: 1.5, hazeKind: 'sulphur' as const };
  const sulphurProfile = skyProfile(sulphurWorld, airMaterial(sulphurWorld)!, boundary);
  expect(sulphurProfile.every(Number.isFinite)).toBe(true);
  expect(new Uint32Array(sulphurProfile.buffer, 0, 6)[3]).toBe(2);

  const wetProfile = skyProfile(WORLDS.wet, airMaterial(WORLDS.wet)!, boundary);
  expect(new Uint32Array(wetProfile.buffer, 0, 6)[3]).toBe(3);
  const phaseStart = 6 + 4 + 16 + 512 + 44 + 12 + 4 * (512 + 4) + 512 + 8;
  const idx90 = Math.round(Math.sqrt(0.5) * 1023);
  expect(wetProfile[phaseStart + idx90 * 4]!).toBeGreaterThan(0.75);
  const co2PhaseStart = 6 + 4 + 16 + 512 + 44 + 12 + 4 * (512 + 4) + 512 + 8;
  const co2Profile = skyProfile(WORLDS.dry, airMaterial(WORLDS.dry)!, boundary);
  expect(co2Profile[co2PhaseStart + idx90 * 4]!).toBeGreaterThan(wetProfile[phaseStart + idx90 * 4]!);

  const tarWorld = { ...WORLDS.thick, water: 0, gravity: 1.352, warmth: 94, pressure: 146700, gases: { ch4: 0.05 }, haze: 4.5, hazeKind: 'tar' as const };
  const tarProfile = skyProfile(tarWorld, airMaterial(tarWorld)!, { ...boundary, radiusM: 2575000 });
  const aerosolStart = phaseStart + 1024 * 4;
  const acidStart = aerosolStart + 512 + 8 + 1024 * 4;
  const column = (start: number) => {
    let total = 0;
    for (let i = 1; i < 512; i++) total += (2 * i - 1) * (wetProfile[start + i - 1]! + wetProfile[start + i]!);
    return total;
  };
  expect(wetProfile[acidStart]!).toBeLessThan(wetProfile[aerosolStart]!);
  expect(column(acidStart) / column(aerosolStart)).toBeCloseTo(1, 6);
  expect(tarProfile[aerosolStart + 250]!).toBeGreaterThan(tarProfile[aerosolStart]! * 0.5);
});

it('serves airless worlds with exact spherical horizon, star discs and night background', () => {
  const lamp = { id: 'sun', eastNorthUp: [0, 0, 1] as [number, number, number], radiusRad: 0.005, fluxWm2Um: [1000, 1200, 1100, 900], reflected: false };
  const view = vacuumView([lamp], [0.12, 0.12, 0.12, 0.12], 1737400, 100, [0.001, 0.001, 0.001, 0.001]);
  const sample = view.rays(Float32Array.of(0, 0, 1, 1, 0, 0.1, 0, 0, -1), 0.001);
  expect(sample.ok).toBe(true);
  if (!sample.ok) return;
  const { radianceWm2SrUm: rad, transmission: tr } = sample.value;
  expect(rad[0]).toBeGreaterThan(1e6);
  expect(Array.from(tr!.slice(0, 8))).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  expect(rad[4]).toBeCloseTo(0.001, 6);
  expect(Array.from(tr!.slice(8, 12))).toEqual([0, 0, 0, 0]);
  expect(rad[8]).toBeCloseTo(0.12 / Math.PI * (1000 + Math.PI * 0.001), 2);
  expect(view.volume).toEqual({ radiusM: 1737400, topM: 0 });
  expect(view.bandToRgb).toHaveLength(4);
  expect(view.surface.directWm2Um[0]).toBeCloseTo(1000, 4);
  expect(view.surface.skyWm2Um[0]).toBeCloseTo(Math.PI * 0.001, 6);
  expect(view.emission).toEqual({ oxygenCdM2: 0, nightWm2SrUm: [0.001, 0.001, 0.001, 0.001] });
  expect(view.rays(Float32Array.of(0, 0, 0), 0.001).ok).toBe(false);
});

it('keeps faint distant echoes from body-centre sources when local surface lighting folds them into background', () => {
  const star = { id: 'A', direction: [0, 0, 1] as const, distanceM: 1e11, angularHalfWidthRad: 0.004, irradianceWm2: 100, isEcho: false };
  const echo = { id: 'A->A8', direction: [1, 0, 0] as const, distanceM: 5e11, angularHalfWidthRad: 1e-6, irradianceWm2: 1e-7, isEcho: true };
  const light = {
    takes: () => ({ ok: true as const, value: { reflected: 0.12 } }),
    sources: (_band: unknown, spot?: unknown) => ({
      ok: true as const,
      value: {
        strong: spot ? [star] : [star, echo],
        hidden: [],
        background: { totalIrradianceWm2: 0 },
      },
    }),
  };
  const got = skyLighting(light as never, { direction: [0, 0, 1], cellM: 500, heightM: 50 }, false);
  expect(got.ok).toBe(true);
  if (!got.ok) return;
  expect(got.value.lamps.map(l => l.id)).toEqual(['A', 'A->A8']);
});
