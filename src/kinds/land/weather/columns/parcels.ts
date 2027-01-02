import { madeRecord } from '../../../../core/loading/maker-request';
import { len, scale, unit } from '../../../../core/math/vec';
import { byName } from '../../../../core/random/chain';
import { failed, succeeded } from '../../../../core/result';
import { eastNorthToTangent, transportOnSphere, windowSeed } from '../../../../makers/land/weather/math';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { cloudForms, type CloudForm } from '../../../../makers/land/weather/sky/forms';
import type { Footprint } from '../../../../makers/shared/particles/cover';
import type { Answer } from '../../../../universe/address/faces';
import { SECOND, window } from '../../../../universe/time/clock';
import { weatherCore, type Core } from '../core';

export type ParcelReader = (words: Float32Array, key: number, place: Footprint, heightM: number, ageH: number) => Float32Array;
export interface ParcelForm extends CloudForm {
  read?: (place: Footprint, heightM: number) => { liquid: number; ice: number; rain: number; cover: number };
}

const km = (metres: number) => metres / 1000;

export function parcelReader(core: Pick<Core, 'room' | 'memory' | 'at' | 'size' | 'parcel'>): Answer<ParcelReader> {
  const { parcel } = core;
  if (!parcel) return failed({ kind: 'part-not-in-yet', what: 'generated cloud parcels in the weather maker' });
  let buffer: ArrayBufferLike | undefined;
  let wordsView: Float32Array | undefined;
  let outView: Float32Array | undefined;
  let lastAt = -1, lastLen = -1, lastOutAt = -1, lastOutLen = -1;
  return succeeded((words, key, place, heightM, ageH) => {
    const at = core.room(words.length);
    if (core.memory.buffer !== buffer) {
      buffer = core.memory.buffer;
      lastAt = -1;
      lastOutAt = -1;
    }
    if (at !== lastAt || words.length !== lastLen) {
      wordsView = new Float32Array(buffer, at, words.length);
      lastAt = at;
      lastLen = words.length;
    }
    wordsView!.set(words);
    const [x, y, z] = place.surfaceM;
    madeRecord(parcel(key, km(x), km(y), km(z), km(heightM), km(place.cellM), ageH), 'cloud parcel');
    const start = core.at(), count = core.size();
    if (core.memory.buffer !== buffer) {
      buffer = core.memory.buffer;
      lastAt = -1;
      lastOutAt = -1;
    }
    if (start !== lastOutAt || count !== lastOutLen) {
      outView = new Float32Array(buffer, start, count);
      lastOutAt = start;
      lastOutLen = count;
    }
    return outView!;
  });
}

export async function openParcels(): Promise<Answer<ParcelReader>> {
  const ready = await weatherCore.soon();
  if (!ready.ok) return failed({ kind: 'not-loaded', face: 'clouds', why: ready.error.message });
  return weatherCore.ask(parcelReader);
}

function record(form: CloudForm, air: WeatherSample) {
  const { sheet, tower, flow } = form;
  const words = [km(form.baseM), km(form.topM), km(form.widthM), form.cover,
    form.driftEastMS, form.driftNorthMS, flow.shearEastMS, flow.shearNorthMS];
  if (sheet) {
    const { structure } = sheet;
    words.push(sheet.extinctionPerKm, sheet.iceShare, sheet.lumpiness, sheet.rolls, sheet.turrets, sheet.fray,
      km(sheet.virgaDepthM), sheet.holes, sheet.cavumPits, km(structure?.wavelengthM ?? 0), km(sheet.billowHeightM),
      structure?.lifted ?? 0, structure?.shearPerS ?? 0, structure?.depthScale ?? 0,
      structure?.belowEastMS ?? 0, structure?.belowNorthMS ?? 0);
  } else if (tower || form.streetAlignment !== undefined) {
    words.push(km(air.lift.freezingLevelM), km(air.lift.glaciationLevelM), form.streetAlignment ?? 0, km(air.radiusM));
    if (tower) words.push(tower.intensity, tower.anvilShare, km(tower.anvilReachM), tower.updraughtMS,
      tower.shear6kmMS, tower.rotation, tower.wallCloud, tower.funnelCloud, tower.gustFrontMS, tower.shelfCloud,
      tower.rollCloud, tower.mammatus, tower.pileusCap, tower.rainRateMmH, tower.hailIndex, tower.flashRatePerKm2H);
  } else words.push(form.extinctionPerKm, air.sky.fog.iceShare);
  return new Float32Array(words);
}

export function parcels(air: WeatherSample, read?: ParcelReader): ParcelForm[] {
  const forms = cloudForms(air);
  if (!read) return forms;
  // source: cloud/planet-clouds-4 fog.rs, 0.075 h texture cycle and 0.37 turns per cycle repeat after 100 cycles.
  const mistAgeH = window(air.moment, 27000n * SECOND).share * 7.5;
  // source: cloud/planet-clouds-4 clouds.rs, overlapping six hour generations.
  const lifetime = 21600n * SECOND;
  const generations = [0n, lifetime / 2n].map(offset => window(air.moment, lifetime, offset));
  return forms.filter(form => form.outflowM === undefined).map(form => {
    if (form.sheet?.grains) return form;
    const words = record(form, air);
    const span = read(words, 0, { seed: 0, surfaceM: [0, 0, 0], cellM: 0 }, 0, 0);
    const baseM = span[0]! * 1000, topM = span[1]! * 1000;
    const stationary = (!form.sheet && !form.tower && form.streetAlignment === undefined)
      || Boolean(form.sheet?.wave) || (form.driftEastMS === 0 && form.driftNorthMS === 0 && !form.tower && form.streetAlignment === undefined);
    const grown = Boolean(form.tower) || form.streetAlignment !== undefined;
    let cachedSeed = NaN, partSeed = 0;
    const keys: number[] = [];
    return {
      ...form, baseM, topM,
      read(place: Footprint, heightM: number) {
        if (place.seed !== cachedSeed) {
          cachedSeed = place.seed;
          partSeed = byName(place.seed, 'part', form.cause);
          for (let i = 0; i < generations.length; i++) keys[i] = windowSeed(partSeed, 'weather.billow', generations[i]!.number, i);
        }
        const radiusM = len(place.surfaceM), up = unit(place.surfaceM, radiusM);
        const wind = stationary ? undefined : eastNorthToTangent(up, form.driftEastMS, form.driftNorthMS);
        let liquid = 0, ice = 0, rain = 0;
        for (let i = 0; i < (stationary ? 1 : generations.length); i++) {
          const { share } = generations[i]!;
          const weight = stationary ? 1 : Math.sin(Math.PI * share) ** 2;
          if (!weight) continue;
          const key = stationary ? partSeed : keys[i]!;
          const source = stationary ? place : { ...place, surfaceM: scale(transportOnSphere(up, wind!, (0.5 - share) * 21600, radiusM), radiusM) };
          const parts = read(words, key, source, heightM, stationary ? mistAgeH : share * 6);
          const liq = parts[0]! + parts[2]!;
          if (grown) {
            if (liq > liquid) liquid = liq;
            if (parts[1]! > ice) ice = parts[1]!;
            if (parts[3]! > rain) rain = parts[3]!;
          } else {
            liquid += weight * liq;
            ice += weight * parts[1]!;
            rain += weight * parts[3]!;
          }
        }
        return { liquid, ice, rain, cover: liquid + ice > 0 ? 1 : 0 };
      },
    };
  });
}

