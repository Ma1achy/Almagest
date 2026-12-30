import { kiloparsecCm, parsecM } from '../../../../core/physics/constants';
import { defaultCosmology } from '../../../../core/physics/cosmology';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';
import { catalogueAddress } from '../../../../universe/catalogue/address';
import { mpcOf, type Sky } from '../../../../universe/catalogue/index';
import type { Vec3 } from '../../../../universe/interface';
import { addressRow, keyOf } from '../../../../universe/rows';
import type { Site, Triple } from '../core';
import { NH0 } from './clouds';
import { behindOf, LIT, starsOf, type Lit, type LitName, type March } from './view';
import { halosInChecked } from '../web/map';
import OLD from './lit.json';

export interface PrimordialGasRecord {
  readonly address: string;
  readonly seed: number;
  readonly redshift: number;
  readonly label: string;
  readonly words: string;
  readonly block: {
    readonly centreMpc?: Triple;
    readonly acrossMpc?: number;
    readonly acrossKpc?: number;
    readonly level?: number;
    readonly cells: number;
    readonly sub?: 2 | 3;
    readonly even?: number;
    readonly thin?: readonly [number, number];
  };
  readonly ionising: {
    readonly seed: number;
    readonly threads: readonly [number, number];
    readonly core?: readonly [number, number, number, number, number];
    readonly atomsPerCm3: number;
    readonly photonsPerS: number;
    readonly ageS: number;
    readonly clump: number;
    readonly axis: Triple;
    readonly cosine: number;
    readonly widen?: number;
    readonly soften?: readonly [number, number];
  };
  readonly eyeBox: [number, number, number];
  readonly lookAtBox: [number, number, number];
  readonly tanHalfFov: number;
  readonly marches: readonly March[];
  readonly exposure: number;
  readonly halo: number;
  readonly depth: number;
  readonly points: readonly (readonly number[])[];
  readonly behind: readonly (readonly number[])[];
}

const ZERO_CORE: readonly [number, number, number, number, number] = [0, 0, 0, 0, 0];
const YEAR_SECONDS = 3.156e7;
const MEGAPARSEC_M = parsecM * 1e6;

export function gasRecordFromPreset(name: LitName, seed = 1): PrimordialGasRecord {
  const preset: Lit = LIT[name];
  const block = preset.block;
  const src = preset.source;
  return {
    address: `primordial/${name}`,
    seed,
    redshift: preset.z,
    label: preset.label,
    words: preset.words,
    block: 'even' in block
      ? { even: block.even, acrossKpc: block.kpc, cells: 8 }
      : { centreMpc: block.centre, acrossMpc: block.across, level: block.level, cells: block.cells, sub: block.sub, thin: block.thin },
    ionising: {
      seed: src.seed,
      threads: src.threads,
      core: src.core,
      atomsPerCm3: src.atoms ?? NH0 * (1 + preset.z) ** 3,
      photonsPerS: src.photons,
      ageS: src.years * YEAR_SECONDS,
      clump: src.clump,
      axis: src.axis ?? [0, 0, 1],
      cosine: src.cosine ?? 1,
      widen: src.widen,
      soften: src.soften,
    },
    eyeBox: [...preset.eye],
    lookAtBox: [...preset.at],
    tanHalfFov: preset.tan,
    marches: preset.marches,
    exposure: preset.exposure,
    halo: preset.halo,
    depth: preset.depth,
    points: starsOf(name),
    behind: behindOf(name),
  };
}

export function siteFromGasRecord(record: PrimordialGasRecord): Site {
  const acrossKpc = record.block.acrossKpc ?? (record.block.acrossMpc! / (1 + record.redshift) * 1e3);
  return {
    at: [0.5, 0.5, 0.5],
    core: record.ionising.core ?? ZERO_CORE,
    threads: record.ionising.threads,
    seed: record.ionising.seed,
    n0: record.ionising.atomsPerCm3,
    across: acrossKpc * kiloparsecCm,
    photons: record.ionising.photonsPerS,
    seconds: record.ionising.ageS,
    clump: record.ionising.clump,
    axis: record.ionising.axis,
    cosine: record.ionising.cosine,
  };
}

export function boxWidthM(record: PrimordialGasRecord): number {
  const acrossMpc = record.block.acrossMpc ?? (record.block.acrossKpc! * 1e-3 * (1 + record.redshift));
  return acrossMpc * MEGAPARSEC_M;
}

// source: Kennicutt (1998) / Madau & Dickinson (2014) ionising photon yield ~1.5e53 s^-1 per Msun/yr SFR with escape fraction f_esc ~ 0.15 at z > 6.
const IONISING_PHOTONS_PER_SFR = 1.5e53;
const BUBBLE_ESCAPE_FRACTION = 0.15;
// source: Bromm, Kudritzki & Loeb (2001) ApJ 552, 464 Pop III 120 Msun zero-metallicity star ionising output ~1.4e50 s^-1 over 2.5 Myr.
const FIRST_STAR_PHOTONS_PER_S = 1.4e50;
const FIRST_STAR_AGE_YEARS = 2.5e6;
const ZERO_TRIPLE: Triple = [0, 0, 0];

function tripleOf(values: readonly number[]): Triple {
  return [values[0]!, values[1]!, values[2]!];
}

export function gasRecordFromAddress(
  sky: Sky,
  seed: number,
  addressKey: string,
  redshiftOverride?: number,
): Result<PrimordialGasRecord, AnswerFault> {
  const parts = placeParts(addressKey);
  if (!parts.ok) return failed({ kind: 'outside-law', law: 'address', says: `Not a valid place key: ${addressKey}` });
  const parsed = catalogueAddress(parts.value.galaxy);
  if (!parsed.ok) return failed({ kind: 'outside-law', law: 'address', says: `Not a catalogue galaxy: ${parts.value.galaxy}` });
  const law = defaultCosmology();
  const z = redshiftOverride ?? 11;
  const etaMpc = law.etaMpc(z);
  const found = sky.recordNow(parsed.value, etaMpc);
  if (!found.ok) return failed({ kind: 'nothing-there', address: addressKey, what: found.error.message });
  const rec = found.value;
  const centreMpc = mpcOf(rec.place) as Vec3;
  const sfr = Math.max(0.1, rec.galaxy.sfr);
  const isQuasar = rec.nucleus > 1e44;
  const isFirstStar = !isQuasar && z >= 16;
  const photonsPerS = isQuasar
    ? Math.max(1e55, rec.nucleus / (2.18e-11 * 3))
    : isFirstStar
      ? FIRST_STAR_PHOTONS_PER_S
      : Math.max(1e51, sfr * IONISING_PHOTONS_PER_SFR * BUBBLE_ESCAPE_FRACTION);
  const ageYears = isQuasar
    ? 1e6
    : isFirstStar
      ? FIRST_STAR_AGE_YEARS
      : Math.min(2e8, Math.max(1e6, rec.galaxy.age * 1e9 * 0.4));
  const atomsPerCm3 = isQuasar ? 1e-5 : NH0 * (1 + z) ** 3;
  // source: Strömgren sphere radius R_S = (3 Q / (4 pi alpha_B C n_H^2))^(1/3), scaled to comoving Mpc for box framing.
  const clump = isQuasar ? 0 : isFirstStar ? 1 : 3;
  const alphaB = 1.43e-13;
  const stromgrenCm = Math.cbrt((3 * photonsPerS * ageYears * YEAR_SECONDS) / (4 * Math.PI * atomsPerCm3 * (1 + clump * atomsPerCm3 * alphaB * ageYears * YEAR_SECONDS)));
  const stromgrenComovingMpc = Math.max(0.15, Math.min(20, stromgrenCm / (kiloparsecCm * 1e3) * (1 + z)));
  const acrossMpc = isQuasar ? 1.5 : isFirstStar ? Math.max(0.4, 2.2 * stromgrenComovingMpc) : Math.max(2, 2.8 * stromgrenComovingMpc);
  const haloSeed = ((rec.galaxy.name.lo ^ seed) & 0x7fff) || 5;
  const axis: Triple = [rec.axis[0], rec.axis[1], rec.axis[2]];
  const starScale = Math.max(0.5, Math.min(4, rec.galaxy.light.r / 1e9));
  const starGlow = tripleOf(OLD.glow.star);
  const quasarGlow = tripleOf(OLD.glow.quasar);

  const marches: readonly March[] = isQuasar
    ? [{
      steps: 260,
      far: 1.4,
      soft: 0.12,
      ionised: [quasarGlow[0] / OLD.quasarOver, quasarGlow[1] / OLD.quasarOver, quasarGlow[2] / OLD.quasarOver],
      neutral: ZERO_TRIPLE,
      rim: ZERO_TRIPLE,
      dims: ZERO_TRIPLE,
      fall: 0.22,
    }]
    : isFirstStar
      ? [{
        steps: 240,
        far: 1.5,
        soft: 0.035,
        ionised: starGlow,
        neutral: [0.005 * Math.max(...starGlow), 0.01 * Math.max(...starGlow), 0.03 * Math.max(...starGlow)],
        rim: [starGlow[0] * 0.25, starGlow[1] * 0.25, starGlow[2] * 0.25],
        dims: [0.05, 0.04, 0.03],
      }]
      : [{
        steps: 220,
        far: 1.2,
        soft: 0.022,
        ionised: [0.008, 0.008, 0.012],
        neutral: [0.08, 0.2, 0.52],
        rim: [0.75, 0.315, 0.465],
        dims: [2.4, 1.95, 1.5],
      }];

  return succeeded({
    address: addressKey,
    seed,
    redshift: z,
    label: isQuasar
      ? `Quasar halo at z=${z.toFixed(1)}`
      : isFirstStar
        ? `First star halo at z=${z.toFixed(1)}`
        : `Reionisation bubble at z=${z.toFixed(1)}`,
    words: isQuasar
      ? `Active nucleus lighting its halo at z = ${z.toFixed(1)}, L_AGN = ${rec.nucleus.toExponential(2)} erg/s.`
      : isFirstStar
        ? `First-generation star in halo ${addressKey} clearing ${stromgrenComovingMpc.toFixed(2)} cMpc at z = ${z.toFixed(1)}.`
        : `Seeded galaxy ${addressKey} clearing a ${stromgrenComovingMpc.toFixed(2)} cMpc ionised bubble at z = ${z.toFixed(1)} (SFR ${sfr.toFixed(1)} Msun/yr).`,
    block: {
      centreMpc: [centreMpc[0], centreMpc[1], centreMpc[2]],
      acrossMpc,
      level: isQuasar ? 14 : isFirstStar ? 16 : 12,
      cells: 96,
      sub: isFirstStar ? 3 : 2,
      thin: isQuasar ? [0.12, 25] : undefined,
    },
    ionising: {
      seed: haloSeed,
      threads: isQuasar ? [1.05, 8] : isFirstStar ? [0.32, 22] : [0.25, 16],
      core: isQuasar ? [900, 0.014, 0.98, 0, 0] : undefined,
      atomsPerCm3,
      photonsPerS,
      ageS: ageYears * YEAR_SECONDS,
      clump,
      axis,
      cosine: isQuasar ? 0.45 : 1,
      soften: isQuasar ? [3, 4] : undefined,
    },
    eyeBox: isQuasar ? [0.42, 0.03, 0.6] : isFirstStar ? [0.5, 0.03, 0.6] : [0.455, 0.385, 0.535],
    lookAtBox: isQuasar ? [0.5, 0.5, 0.5] : isFirstStar ? [0.5, 0.5, 0.49] : [0.5, 0.5, 0.495],
    tanHalfFov: isQuasar ? 0.66 : isFirstStar ? 0.72 : 0.95,
    marches,
    exposure: isQuasar ? 1.1 : isFirstStar ? OLD.exposure['first-star'] : 4.682,
    halo: isQuasar ? 0.03 : isFirstStar ? 0.05 : 0,
    depth: isQuasar ? 0.9 : isFirstStar ? 1 : 1.35,
    points: [[0.5, 0.5, 1.5 * starScale, 1.8 * starScale, 2.2 * starScale]],
    behind: [],
  });
}

export function gasRecordNear(
  sky: Sky,
  seed: number,
  eyeMpc: Vec3,
  redshift = 11,
): Result<PrimordialGasRecord, AnswerFault> {
  const wideMpc = 16;
  const corner: Vec3 = [eyeMpc[0] - wideMpc * 0.5, eyeMpc[1] - wideMpc * 0.5, eyeMpc[2] - wideMpc * 0.5];
  const halos = halosInChecked(sky, corner, wideMpc, Math.min(12, Math.max(0, redshift)));
  if (halos.ok && halos.value.length > 0) {
    for (const halo of halos.value) {
      const built = gasRecordFromAddress(sky, seed, halo.address, redshift);
      if (built.ok) return built;
    }
  }
  const cell: Vec3 = [Math.floor(eyeMpc[0] / 32), Math.floor(eyeMpc[1] / 32), Math.floor(eyeMpc[2] / 32)];
  const rows = sky.tileRows({ level: 10, cell });
  if (rows.count > 0) {
    const addr = keyOf(addressRow(rows, 0));
    return gasRecordFromAddress(sky, seed, addr, redshift);
  }
  return failed({ kind: 'nothing-there', address: `${cell[0]}/${cell[1]}/${cell[2]}`, what: 'early galaxy halo for bubble' });
}
