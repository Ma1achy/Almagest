import { catalogueOf } from '../../../../../universe/catalogue/shared';
import { keyOf, type Sky } from '../../../../../universe/catalogue/index';
import type { Address, GalaxyRecord, Vec3 } from '../../../../../universe/interface';
import { addressRow } from '../../../../../universe/rows';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { AnswerFault } from '../../../../../universe/address/faces';
import { defaultCosmology } from '../../../../../core/physics/cosmology';
import PAIR from '../pair.json';
import { closeOf, type CloseName, type PairZ } from './view';
import type { Afar, YoungRecord } from './stars';

export interface YoungGalaxySceneRecord {
  readonly address: string;
  readonly label: string;
  readonly words: string;
  readonly galaxy: YoungRecord;
  readonly inclinationDeg: number;
  readonly azimuthDeg: number;
  readonly widthKpc?: number;
  readonly exposure: number;
  readonly afar?: Afar;
  readonly behind: readonly (readonly number[])[];
}

// source: Calzetti et al. (2000) UV-to-V attenuation ratio k(0.15 um) / k(0.55 um).
const AUV_OVER_AV = 2.55;

export function youngRecordFromGalaxy(record: GalaxyRecord): YoungRecord {
  const g = record.galaxy;
  const id = String((BigInt(g.name.hi >>> 0) << 32n) | BigInt(g.name.lo >>> 0));
  const quiet = g.quietSince > 0 ? Math.min(1, g.quietSince / 0.5) : Math.max(0, Math.min(1, (-g.offset - 0.7) / 0.7));
  const mu = (g.hi + g.h2) / Math.max(1, g.stars);
  const auv = Math.max(0, g.av * AUV_OVER_AV);
  const red = g.z >= 4 && g.radius < 0.35 && record.nucleus > 1e43 ? 1 : 0;
  return {
    id,
    z: g.z,
    t: g.t,
    Ms: g.stars,
    sfr: g.sfr,
    quiet,
    re: Math.max(0.08, g.radius),
    mu,
    vrot: Math.max(15, g.speed),
    settled: g.settled,
    clumpy: g.clumpy,
    auv,
    lagn: record.nucleus,
    red,
    bar: g.bar,
    arms: g.arms > 0 ? 1 : 0,
    thick: g.thickness,
  };
}

export function youngSceneFromGalaxyRecord(
  record: GalaxyRecord,
  options: { readonly inclinationDeg?: number; readonly azimuthDeg?: number; readonly exposure?: number; readonly afar?: Afar } = {},
): YoungGalaxySceneRecord {
  const galaxy = youngRecordFromGalaxy(record);
  const rd = galaxy.re / 1.68;
  const defaultExposure = 1e-28 * Math.max(0.02, Math.min(200, (rd * rd) / Math.max(1e-2, galaxy.sfr * 0.25 + galaxy.Ms * 1e-10)));
  return {
    address: keyOf(record.address),
    label: `Galaxy ${keyOf(record.address)}`,
    words: `z = ${galaxy.z.toFixed(2)}, ${galaxy.t.toFixed(2)} Gyr, ${(galaxy.Ms / 1e9).toFixed(2)}e9 suns, SFR ${galaxy.sfr.toFixed(1)} suns/yr`,
    galaxy,
    inclinationDeg: options.inclinationDeg ?? 42,
    azimuthDeg: options.azimuthDeg ?? 20,
    exposure: options.exposure ?? defaultExposure,
    afar: options.afar,
    behind: [],
  };
}

export function youngSceneFromAddress(
  seed: number,
  address: Address,
  redshift: number,
  options: { readonly sky?: Sky; readonly inclinationDeg?: number; readonly azimuthDeg?: number; readonly afar?: Afar } = {},
): Result<YoungGalaxySceneRecord, AnswerFault> {
  const sky = options.sky ?? catalogueOf(seed);
  const etaMpc = redshift > 0 ? defaultCosmology().etaMpc(redshift) : defaultCosmology().etaNowMpc;
  const loaded = sky.recordNow(address, etaMpc, true);
  if (!loaded.ok) {
    return failed({ kind: 'nothing-there', address: keyOf(address), what: loaded.error.message });
  }
  return succeeded(youngSceneFromGalaxyRecord(loaded.value, options));
}

export function youngSceneNear(
  sky: Sky,
  seed: number,
  eyeMpc: Vec3,
  redshift = 2.2,
  options: { readonly inclinationDeg?: number; readonly azimuthDeg?: number; readonly afar?: Afar } = {},
): Result<YoungGalaxySceneRecord, AnswerFault> {
  const cell: Vec3 = [Math.floor(eyeMpc[0] / 32), Math.floor(eyeMpc[1] / 32), Math.floor(eyeMpc[2] / 32)];
  const rows = sky.tileRows({ level: 10, cell });
  const tryCount = Math.min(rows.count, 16);
  for (let i = 0; i < tryCount; i++) {
    const built = youngSceneFromAddress(seed, addressRow(rows, i), redshift, { ...options, sky });
    if (built.ok) return built;
  }
  return failed({ kind: 'nothing-there', address: `10/${cell[0]}/${cell[1]}/${cell[2]}`, what: 'early galaxy near camera' });
}

export function youngSceneFromPreset(name: CloseName): YoungGalaxySceneRecord {
  const close = closeOf(name);
  let afar: Afar | undefined;
  const [how, zText] = name.split(' ') as ['eye' | 'camera', PairZ | undefined];
  if (how === 'eye' && zText && Object.hasOwn(PAIR, zText)) {
    afar = { z: close.g.z, neutral: PAIR[zText].neutral };
  }
  return {
    address: `primordial/young/${name}`,
    label: close.label || name,
    words: close.words,
    galaxy: close.g,
    inclinationDeg: close.incl,
    azimuthDeg: close.az,
    widthKpc: close.width,
    exposure: close.exposure,
    afar,
    behind: close.behind,
  };
}
