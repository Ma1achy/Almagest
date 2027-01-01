import { assert, expect, it } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import { planckJs } from '../../../src/core/physics/constants';
import { facesFor } from '../../../src/session/plug/faces';
import type { Plug } from '../../../src/session/plug/contract';
import type { LightOf, SourceFilter } from '../../../src/makers/shared/light/gives';
import type { CandidateLightSource, ResolvedLightSource } from '../../../src/makers/shared/light/sources/records';
import { sourcesForPlace } from '../../../src/makers/shared/light/sources/place';
import { buildGivesReading } from '../../../src/makers/shared/light/reading';
import { TWELVE_BANDS } from '../../../src/core/physics/light/spectrum/bands';
import { NONE } from '../../../src/universe/common';
import { placeKey } from '../../../src/universe/address/place-key';
import { answer, area, GEAR } from '../../../src/observe/gear';
import plug from '../../../src/observe/plug';
import { WAVES } from '../../../src/observe/light';

const universe = { seed: 42, how: NONE };
const location = { galaxy: '10/14/-56/9/0', star: [8, 12, 3, 0, 17] as const };
const observer = placeKey({ ...location, body: 'A1' }), target = placeKey({ ...location, body: 'A' });
const absent = failed({ kind: 'part-not-in-yet', what: 'test light' });
const missingAir = failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' });

function takeWithLight(hasAir: boolean, hasBackground = false, onFilter?: (filter: SourceFilter | undefined) => void) {
  const light: LightOf = {
    at: () => absent, incident: () => absent, gives: () => absent, takes: () => absent,
    sources: (band, spot, _lamps, filter) => {
      onFilter?.(filter);
      if (spot && !hasAir) return missingAir;
      if (spot) expect(spot.direction).toEqual([0, 1, 0]);
      const frequencyHz = Math.sqrt(band.nuHiHz * band.nuLoHz), transmission = spot ? .25 : 1;
      const irradianceWm2 = band.id === 'observe-550' ? 100 * planckJs * frequencyHz * transmission : 0;
      const source: ResolvedLightSource = {
        id: 'A', address: target, family: 'stars-and-corona', isEcho: false, direction: [0, 1, 0], distanceM: 1e12,
        angularHalfWidthRad: .001, emittedMoment: 0n, frequencyRatio: 1, lightDelayS: 0, extraEchoDelayS: 0,
        visibleShare: 1, airTransmittance: transmission, irradianceWm2, spectralFluxWm2Hz: 0, parts: [],
      };
      return succeeded({ band, moment: 0n, observerPositionM: [0, 0, 0], strong: [source], hidden: [], totalIrradianceWm2: irradianceWm2,
        background: { countMerged: 0, totalIrradianceWm2: 0, spectralFluxWm2Hz: 0, netFluxVectorWm2: [0, 0, 0], meanDirection: null, anisotropy: 0, skyDiffuseWm2: 0 } });
    },
  };
  if (hasBackground) light.backgroundWm2Sr = (band, at, footprintSr) => {
    expect(at).toBe(target);
    expect(footprintSr).toBeGreaterThan(0);
    return succeeded(band.id === 'observe-550' ? 1e10 * planckJs * Math.sqrt(band.nuHiHz * band.nuLoHz) : 0);
  };
  const source: Plug = { id: 'light', name: 'Light', ticket: '74', gives: { light: { open: async () => ({ of: async () => succeeded(light) }) } } };
  return facesFor([plug, source], universe)(plug);
}

it('counts received photons, applies the real instrument response and passes through missing air', async () => {
  const gear = GEAR.metre, exposureS = 2, spot = { direction: [0, 3, 0] as [number, number, number], cellM: 1 };
  const face = await takeWithLight(true)('instruments');
  assert.isTrue(face.ok);
  const read = await face.value.of({ address: observer, moment: 0n });
  assert.isTrue(read.ok);
  const noAir = read.value.counts({ target, gear, exposureS });
  const throughAir = read.value.counts({ target, gear, exposureS, spot });
  assert.isTrue(noAir.ok);
  assert.isTrue(throughAir.ok);
  const photons = 100 * area(gear.optics) * exposureS;
  expect(noAir.value.photons).toBeCloseTo(photons, 9);
  expect(throughAir.value.wavelengthRangeNm).toEqual([315, 1105]);
  expect(throughAir.value.signalE).toBeCloseTo(.25 * photons * answer(gear)[0]![WAVES.indexOf(550)]!, 9);
  expect(throughAir.value.shotNoiseE ** 2).toBeCloseTo(throughAir.value.signalE, 9);
  expect(read.value.expose({ target, gear, exposureS, spot })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(read.value.counts({ target, gear, exposureS: NaN })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });

  const unmodelled = await takeWithLight(false)('instruments');
  assert.isTrue(unmodelled.ok);
  const site = await unmodelled.value.of({ address: observer, moment: 0n });
  assert.isTrue(site.ok);
  expect(site.value.counts({ target, gear, exposureS, spot })).toEqual(missingAir);
});

it('adds aperture sky, dark and read variance and detects peak-pixel saturation', async () => {
  const face = await takeWithLight(true, true)('instruments');
  assert.isTrue(face.ok);
  const at = await face.value.of({ address: observer, moment: 0n });
  assert.isTrue(at.ok);
  const gear = GEAR.metre, exposureS = 2;
  const channels = [{ pixels: 4, sourceShare: .8, peakShare: .4 }];
  const exposure = { target, gear, exposureS, readout: { channels } };
  const result = at.value.expose(exposure);
  assert.isTrue(result.ok);
  expect(await plug.doctor({ ...universe, address: observer, moment: 0n }, takeWithLight(true, true))).toMatchObject({ state: 'healthy' });
  expect(await plug.doctor({ ...universe, address: observer, moment: 0n }, takeWithLight(true))).toMatchObject({ state: 'late' });
  const response = answer(gear)[0]![WAVES.indexOf(550)]!;
  const due = area(gear.optics) * response * exposureS;
  const expectedSky = due * 1e10 * (gear.sensor.pixelUm * 1e-6 / gear.optics.focalM) ** 2 * 4;
  const expectedSignal = due * 100 * .8;
  const expectedDark = gear.sensor.darkE * exposureS * 4;
  const gain = gear.sensor.gains[0];
  const expectedReadVariance = 4 * (gain.readE ** 2 + gain.ePerStep ** 2 / 12);
  expect(result.value.signalE).toBeCloseTo(expectedSignal, 9);
  expect(result.value.skyE).toBeCloseTo(expectedSky, 9);
  expect(result.value.darkE).toBeCloseTo(expectedDark, 9);
  expect(result.value.readVarianceE2).toBeCloseTo(expectedReadVariance, 9);
  expect(result.value.noiseE ** 2).toBeCloseTo(expectedSignal + expectedSky + expectedDark + expectedReadVariance, 9);
  expect(result.value.saturated).toBe(false);
  const lowWell = { ...gear, sensor: { ...gear.sensor, gains: [{ ...gain, fullE: .001 }] as const } };
  expect(at.value.expose({ ...exposure, gear: lowWell })).toMatchObject({ ok: true, value: { saturated: true } });
});

it('requests only direct target sources and skips non-target emissions and echoes while keeping occlusion exact', async () => {
  const seenFilters: (SourceFilter | undefined)[] = [];
  const face = await takeWithLight(true, false, filter => seenFilters.push(filter))('instruments');
  assert.isTrue(face.ok);
  const at = await face.value.of({ address: observer, moment: 0n });
  assert.isTrue(at.ok);
  assert.isTrue(at.value.counts({ target, gear: GEAR.metre, exposureS: 1 }).ok);
  expect(seenFilters.length).toBe(WAVES.length);
  expect(seenFilters[0]).toEqual({ onlyAddresses: [target], includeEchoes: false });

  const band = TWELVE_BANDS.find(item => item.id === 'visible')!;
  let nonTargetEvaluations = 0;
  const starRecord = {
    kind: 'stars-and-corona' as const, address: target, massKg: 1.9885e30, temperatureK: 5772, radiusM: 6.96e8,
    rotationDayS: 25 * 86400, ageGyr: 4.6, metalsDex: 0, seed: 1,
  };
  const blockerRecord = {
    kind: 'stars-and-corona' as const, address: placeKey({ ...location, body: 'A2' }),
    massKg: 1e24, temperatureK: 300, radiusM: 1e8, rotationDayS: 86400, ageGyr: 4.6, metalsDex: 0, seed: 2,
  };
  const reflectorRecord = {
    id: 'A3', address: placeKey({ ...location, body: 'A3' }), family: 'worlds-day-night' as const,
    areaM2: 4 * Math.PI * 1e14, shape: { form: 'sphere' as const },
    takesOptics: { form: 'constant' as const, reflectance: 0.5, source: 'test' }, source: 'test',
  };
  const candidates: CandidateLightSource[] = [
    { id: 'A', address: starRecord, radiusM: 6.96e8, positionAt: [1e11, 0, 0] },
    {
      id: 'A2', address: blockerRecord, radiusM: 2e8, positionAt: [5e10, 0, 0],
      emission: (moment, queryBand) => {
        nonTargetEvaluations++;
        return buildGivesReading({
          address: blockerRecord.address, family: 'worlds-day-night', band: queryBand,
          moment, areaM2: 1, parts: [], darkBecause: 'Dark, because it is a cool blocker',
        });
      },
    },
  ];
  const reflectors = [{
    id: 'A3', address: reflectorRecord, positionAt: [0, 1e11, 0] as const, crossSectionAreaM2: Math.PI * 1e14, mode: 'reflect' as const,
  }];
  const full = sourcesForPlace({ moment: 0n, band, observerPositionM: [0, 0, 0], candidates, reflectors });
  assert.isTrue(full.ok, full.ok ? '' : JSON.stringify(full.error));
  expect(nonTargetEvaluations).toBeGreaterThan(0);
  expect(full.value.strong.some(row => row.isEcho)).toBe(true);
  nonTargetEvaluations = 0;
  const filtered = sourcesForPlace({
    moment: 0n, band, observerPositionM: [0, 0, 0], candidates, reflectors,
    onlyAddresses: [target], includeEchoes: false,
  });
  assert.isTrue(filtered.ok, filtered.ok ? '' : JSON.stringify(filtered.error));
  expect(nonTargetEvaluations).toBe(0);
  expect(filtered.value.strong.every(row => !row.isEcho && row.address === target)).toBe(true);
  const fullStar = full.value.strong.find(row => row.address === target && !row.isEcho)!;
  const filteredStar = filtered.value.strong.find(row => row.address === target && !row.isEcho)!;
  expect(filteredStar.visibleShare).toBeLessThan(1);
  expect(filteredStar.irradianceWm2).toBe(fullStar.irradianceWm2);
  expect(filteredStar.visibleShare).toBe(fullStar.visibleShare);
});
