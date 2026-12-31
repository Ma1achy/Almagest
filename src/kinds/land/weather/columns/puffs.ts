import { madeRecord } from '../../../../core/loading/maker-request';
import { byName } from '../../../../core/random/chain';
import { failed, succeeded } from '../../../../core/result';
import { localEastNorth, windowSeed } from '../../../../makers/land/weather/math';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { cloudForms, type CloudForm } from '../../../../makers/land/weather/sky/forms';
import type { Answer } from '../../../../universe/address/faces';
import { SECOND, window } from '../../../../universe/time/clock';
import type {
  CloudClusterInput,
  CloudFogGridInput,
  CloudPuffInput,
  CloudSheetInput,
  CloudVolumeInput,
} from '../../../../engine/render/volume/clouds/records';
import type { GrainSheet } from '../../../../engine/render/light/sky/grains';
import type { VolumeLampRecord, VolumeLightGridRecord } from '../../../../engine/render/volume/march';
import { weatherCore, type Core } from '../core';
import type { Vector3 } from '../../../../core/math/vec';

export interface GrownCloudRecords {
  readonly clusters: CloudClusterInput[];
  readonly puffs: CloudPuffInput[];
  readonly roofs: Extract<CloudSheetInput, { kind: 3 }>[];
}

export type PuffGrower = (
  words: Float32Array,
  key: number,
  centreDir: Vector3,
  halfKm: number,
  footKm: number,
  ageH: number,
  maxPuffs: number,
) => GrownCloudRecords;

const km = (metres: number) => metres / 1000;

export function puffGrower(core: Pick<Core, 'room' | 'memory' | 'at' | 'size' | 'cloud_puffs'>): Answer<PuffGrower> {
  const { cloud_puffs } = core;
  if (!cloud_puffs) return failed({ kind: 'part-not-in-yet', what: 'cloud puff grower in the weather maker' });
  return succeeded((words, key, centreDir, halfKm, footKm, ageH, maxPuffs) => {
    const at = core.room(words.length);
    new Float32Array(core.memory.buffer, at, words.length).set(words);
    madeRecord(cloud_puffs(key, centreDir[0], centreDir[1], centreDir[2], halfKm, footKm, ageH, maxPuffs), 'cloud puffs');
    const out = new Float32Array(core.memory.buffer, core.at(), core.size());
    const nClusters = Math.round(out[0] ?? 0);
    const nPuffs = Math.round(out[1] ?? 0);
    const nRoofs = Math.round(out[2] ?? 0);
    const clusters: CloudClusterInput[] = [];
    const puffs: CloudPuffInput[] = [];
    const roofs: Extract<CloudSheetInput, { kind: 3 }>[] = [];
    let cursor = 4;
    for (let i = 0; i < nClusters; i++, cursor += 8) {
      clusters.push({
        centerEastM: out[cursor]! * 1000,
        centerNorthM: out[cursor + 1]! * 1000,
        centerHeightM: out[cursor + 2]! * 1000,
        boundRadiusM: out[cursor + 3]! * 1000,
        puffFirst: Math.round(out[cursor + 4]!),
        puffCount: Math.round(out[cursor + 5]!),
        carveScaleM: Math.max(15, out[cursor + 6]! * 1000),
        flags: Math.round(out[cursor + 7]!),
      });
    }
    for (let i = 0; i < nPuffs; i++, cursor += 8) {
      puffs.push({
        eastM: out[cursor]! * 1000,
        northM: out[cursor + 1]! * 1000,
        heightM: out[cursor + 2]! * 1000,
        radiusM: out[cursor + 3]! * 1000,
        squash: out[cursor + 4]!,
        dry: out[cursor + 5]!,
        baseM: out[cursor + 6]! * 1000,
        extScale: out[cursor + 7]!,
      });
    }
    for (let i = 0; i < nRoofs; i++, cursor += 16) {
      roofs.push({
        kind: 3,
        centerEastM: out[cursor]! * 1000,
        centerNorthM: out[cursor + 1]! * 1000,
        baseM: out[cursor + 2]! * 1000,
        topM: out[cursor + 3]! * 1000,
        wideM: out[cursor + 4]! * 1000,
        reachM: out[cursor + 5]! * 1000,
        roofShare: out[cursor + 6]!,
        leanEast: out[cursor + 7]!,
        leanNorth: out[cursor + 8]!,
        dirSin: out[cursor + 9]!,
        dirCos: out[cursor + 10]!,
        rainMmH: out[cursor + 11]!,
        pouches: out[cursor + 12]!,
        stopM: out[cursor + 13]! * 1000,
        seed: Math.round(out[cursor + 14]!),
        freezeM: out[cursor + 15]! * 1000,
      });
    }
    return { clusters, puffs, roofs };
  });
}

export async function openPuffGrower(): Promise<Answer<PuffGrower>> {
  const ready = await weatherCore.soon();
  if (!ready.ok) return failed({ kind: 'not-loaded', face: 'clouds', why: ready.error.message });
  return weatherCore.ask(puffGrower);
}

function risingWords(form: CloudForm, air: WeatherSample) {
  const { tower, flow } = form;
  const words = [
    km(form.baseM), km(form.topM), km(form.widthM), form.cover,
    form.driftEastMS, form.driftNorthMS, flow.shearEastMS, flow.shearNorthMS,
    km(air.lift.freezingLevelM), km(air.lift.glaciationLevelM), form.streetAlignment ?? 0, km(air.radiusM),
  ];
  if (tower) {
    words.push(
      tower.intensity, tower.anvilShare, km(tower.anvilReachM), tower.updraughtMS,
      tower.shear6kmMS, tower.rotation, tower.wallCloud, tower.funnelCloud, tower.gustFrontMS,
      tower.shelfCloud, tower.rollCloud, tower.mammatus, tower.pileusCap, tower.rainRateMmH,
      tower.hailIndex, tower.flashRatePerKm2H,
    );
  }
  return new Float32Array(words);
}

export function cloudRecordsFromWeather(
  air: WeatherSample,
  seed: number,
  up: Vector3,
  surfaceM: number,
  halfM: number,
  footM: number,
  grow?: PuffGrower,
  options?: {
    readonly leastM: Vector3;
    readonly sizeM: Vector3;
    readonly minStepM: number;
    readonly maxSteps?: number;
    readonly lamps: readonly VolumeLampRecord[];
    readonly lightGrid?: VolumeLightGridRecord;
    readonly fog?: CloudFogGridInput;
    readonly extraSheets?: readonly CloudSheetInput[];
    readonly sheetsAt?: CloudVolumeInput['sheetsAt'];
    readonly maxPuffs?: number;
    readonly puffReachM?: number;
    readonly airData?: Float32Array;
    readonly seaSurface?: boolean;
    readonly sunDisc?: boolean;
    readonly slot?: number;
  },
): CloudVolumeInput & { grainSheets: GrainSheet[] } {
  const { east, north } = localEastNorth(up);
  const forms = cloudForms(air);
  const lifetime = 21600n * SECOND;
  const gen = window(air.moment, lifetime, 0n);
  const ageH = gen.share * 6;
  const clusters: CloudClusterInput[] = [];
  const puffs: CloudPuffInput[] = [];
  const sheets: CloudSheetInput[] = [];
  const grainSheets: GrainSheet[] = [];

  const ordered = [...forms].sort((a, b) => Number(Boolean(b.tower)) - Number(Boolean(a.tower)));
  const totalBudget = options?.maxPuffs ?? 12000;
  const hasTower = ordered.some(f => Boolean(f.tower));
  for (const form of ordered) {
    if (form.outflowM !== undefined) continue;
    const partSeed = byName(seed, 'part', form.cause);
    const key = windowSeed(partSeed, 'weather.billow', gen.number, 0);
    if ((form.tower || form.streetAlignment !== undefined) && grow) {
      const reserve = form.tower ? Math.max(256, Math.round(totalBudget * 0.72)) : totalBudget - puffs.length;
      const budget = Math.min(totalBudget - puffs.length, hasTower && form.tower ? reserve : totalBudget - puffs.length);
      const puffHalfM = Math.min(halfM, options?.puffReachM ?? halfM);
      if (budget >= 16) {
        const grown = grow(risingWords(form, air), key, up, km(puffHalfM), km(footM), ageH, budget);
        const puffOffset = puffs.length;
        for (const c of grown.clusters) {
          clusters.push({ ...c, puffFirst: c.puffFirst + puffOffset });
        }
        puffs.push(...grown.puffs);
        sheets.push(...grown.roofs);
      }
      if (!form.tower && form.cover > 0.02 && halfM > puffHalfM * 1.15) {
        const wm = Math.hypot(form.driftEastMS, form.driftNorthMS);
        sheets.push({
          kind: 4,
          baseM: form.baseM,
          topM: form.topM,
          cover: form.cover,
          cellWidthM: Math.max(form.widthM * 1.8, 1200),
          fadeStartM: puffHalfM * 0.72,
          fadeEndM: puffHalfM * 0.98,
          street: form.streetAlignment ?? 0,
          dirSin: wm > 0.1 ? form.driftEastMS / wm : 1,
          dirCos: wm > 0.1 ? form.driftNorthMS / wm : 0,
          freezeM: air.lift.freezingLevelM,
          glaciationM: air.lift.glaciationLevelM,
          seed: key & 0xffff,
        });
      }
      continue;
    }
    const { sheet } = form;
    if (sheet?.grains) {
      grainSheets.push({ ...sheet, grains: sheet.grains });
      continue;
    }
    if (sheet) {
      const windMag = Math.hypot(sheet.driftEastMS, sheet.driftNorthMS);
      const shearMag = Math.hypot(form.flow.shearEastMS, form.flow.shearNorthMS);
      const fibrous = sheet.iceShare > 0.5 && (sheet.fray > 0.35 || sheet.topM - sheet.baseM > 450 || sheet.lumpiness < 0.35);
      if (sheet.wave) {
        const wm = Math.hypot(sheet.wave.eastMS, sheet.wave.northMS) || 1;
        sheets.push({
          kind: 2,
          baseM: sheet.baseM,
          topM: sheet.topM,
          extPerM: Math.max(sheet.extinctionPerKm, 18) * 1e-3,
          ampM: Math.max(420, (sheet.topM - sheet.baseM) * 0.9),
          wavelengthM: Math.max(sheet.cellWidthM, 2500),
          centerEastM: 0,
          centerNorthM: 0,
          halfWidthM: Math.max(sheet.cellWidthM * 0.5, 1600),
          lackM: (240 - 195 * sheet.cover),
          dirSin: sheet.wave.eastMS / wm,
          dirCos: sheet.wave.northMS / wm,
          iceShare: sheet.iceShare,
          seed: key & 0xffff,
        });
      } else if (fibrous) {
        const dirSin = windMag > 0.1 ? sheet.driftEastMS / windMag : 0.7;
        const dirCos = windMag > 0.1 ? sheet.driftNorthMS / windMag : 0.7;
        sheets.push({
          kind: 1,
          baseM: sheet.baseM,
          topM: sheet.topM,
          extPerM: sheet.extinctionPerKm * 1e-3,
          cover: sheet.cover,
          cellWidthM: sheet.cellWidthM,
          threads: Math.max(0.55, sheet.fray),
          fallDepthM: Math.max(sheet.virgaDepthM, 450),
          iceShare: sheet.iceShare,
          dirSin,
          dirCos,
          trailEastM: form.flow.shearEastMS * 280 + sheet.driftEastMS * 90,
          trailNorthM: form.flow.shearNorthMS * 280 + sheet.driftNorthMS * 90,
          seed: key & 0xffff,
        });
      } else {
        const dirSin = shearMag > 0.1 ? form.flow.shearEastMS / shearMag : windMag > 0.1 ? sheet.driftEastMS / windMag : 1;
        const dirCos = shearMag > 0.1 ? form.flow.shearNorthMS / shearMag : windMag > 0.1 ? sheet.driftNorthMS / windMag : 0;
        sheets.push({
          kind: 0,
          baseM: sheet.baseM,
          topM: sheet.topM,
          extPerM: sheet.extinctionPerKm * 1e-3,
          cover: sheet.cover,
          cellWidthM: sheet.cellWidthM,
          lumpiness: sheet.lumpiness,
          rolls: sheet.rolls,
          iceShare: sheet.iceShare,
          holes: sheet.holes,
          dirSin,
          dirCos,
          seed: key & 0xffff,
        });
      }
    }
  }
  if (options?.extraSheets) sheets.push(...options.extraSheets);

  return {
    east,
    north,
    up,
    surfaceM,
    leastM: options?.leastM ?? [-halfM, -halfM, surfaceM],
    sizeM: options?.sizeM ?? [2 * halfM, 2 * halfM, Math.max(16000, ...grainSheets.map(sheet => sheet.topM))],
    freezeM: air.lift.freezingLevelM,
    glaciationM: air.lift.glaciationLevelM,
    minStepM: options?.minStepM ?? Math.max(12, footM),
    maxSteps: options?.maxSteps ?? 192,
    clusters,
    puffs,
    sheets,
    sheetsAt: options?.sheetsAt,
    grainSheets,
    fog: options?.fog,
    lamps: options?.lamps ?? [],
    lightGrid: options?.lightGrid,
    airData: options?.airData,
    seaSurface: options?.seaSurface,
    sunDisc: options?.sunDisc,
    slot: options?.slot,
  };
}
