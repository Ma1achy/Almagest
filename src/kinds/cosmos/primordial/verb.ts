import { catalogueOf } from '../../../universe/catalogue/shared';
import { failed, succeeded, type Result } from '../../../core/result';
import { sayFault, type AnswerFault, type Take } from '../../../universe/address/faces';
import type { AddressedVerbAsk } from '../../../universe/address/verb';
import type { Common } from '../../../universe/common';
import { written, type Moment } from '../../../universe/time/clock';
import { firstLightAt } from '../../../universe/time/afterglow';
import { timeLimitWords } from '../../../universe/time/limit-words';
import { deepFieldFromCatalogue, loadDeepFieldBackground, SPACE_TELESCOPE_10MIN, warmDeepFieldSlices } from './background/deep-field';
import { earlySoon } from './core';
import { solveGasVolume } from './gas/march';
import { gasRecordFromAddress, gasRecordNear } from './gas/record';
import { homeToFirstLight } from './web/journey';

export type PrimordialVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface PrimordialVerbAsk extends Omit<AddressedVerbAsk, 'take'> {
  readonly how: Common;
}

export type PrimordialDoctorAsk = Pick<PrimordialVerbAsk, 'seed' | 'how' | 'moment' | 'address'>;

export type PrimordialDoctorLine = { readonly of: string; readonly state: 'healthy' | 'late' | 'fails'; readonly says: string; readonly next?: string };

export function firstLightAsked(moment: Moment, how: Common): Result<object, AnswerFault> {
  const found = firstLightAt(moment, how);
  if (!found.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(found.error) });
  return found.value
    ? succeeded({
      ...found.value,
      emitted: written(found.value.emitted),
      picture: 'light-scene',
      units: { radiusMpc: 'Mpc', observedTemperatureK: 'K', emittedGyr: 'Gyr' },
    })
    : succeeded({ phase: 'before first light' });
}

export async function deepFieldAsked(ask: PrimordialVerbAsk): Promise<Result<object, PrimordialVerbFault>> {
  const exposureS = ask.flags.exposure !== undefined ? Number(ask.flags.exposure) : SPACE_TELESCOPE_10MIN.exposureS;
  const fovArcsec = ask.flags.fov !== undefined ? Number(ask.flags.fov) : SPACE_TELESCOPE_10MIN.fovArcsec;
  const maxSlices = ask.flags.slices !== undefined ? Number(ask.flags.slices) : undefined;
  const fromMpc = ask.flags['from-mpc'] !== undefined ? Number(ask.flags['from-mpc']) : (maxSlices !== undefined && maxSlices <= 8 ? 3000 : SPACE_TELESCOPE_10MIN.nearMpc);
  if (!(exposureS > 0 && Number.isFinite(exposureS) && fovArcsec > 0 && Number.isFinite(fovArcsec) && fromMpc >= 0 && Number.isFinite(fromMpc))) {
    return failed({ kind: 'usage', say: 'Supply positive --exposure (seconds), --fov (arcsec), and non-negative --from-mpc.' });
  }
  if (maxSlices !== undefined && !(maxSlices >= 1 && Number.isFinite(maxSlices))) {
    return failed({ kind: 'usage', say: 'Supply --slices as a positive integer.' });
  }
  const sky = catalogueOf(ask.seed);
  const meanTable = await loadDeepFieldBackground(sky, SPACE_TELESCOPE_10MIN.faintFluxLimit);
  const deepAsk = {
    seed: ask.seed,
    width: 160,
    height: 90,
    chiRange: [fromMpc, Infinity] as const,
    maxSlices,
    meanTable,
    telescope: { ...SPACE_TELESCOPE_10MIN, exposureS, fovArcsec },
  };
  await warmDeepFieldSlices(deepAsk, sky);
  const picture = deepFieldFromCatalogue(deepAsk, sky);
  if (!picture.ok) return picture;
  const value = picture.value;
  return succeeded({
    seed: ask.seed,
    exposureS: value.exposureS,
    fovArcsec,
    galaxies: value.galaxies.length,
    maxRedshift: value.maxRedshift,
    highZCount: value.highZCount,
    noiseSigmaNJy: value.noiseSigmaNJy,
    unresolvedWm2Sr: value.unresolvedWm2Sr,
    units: { exposureS: 's', fovArcsec: 'arcsec', noiseSigmaNJy: 'nJy', unresolvedWm2Sr: 'W m^-2 sr^-1' },
  });
}

export async function bubbleAsked(ask: PrimordialVerbAsk): Promise<Result<object, PrimordialVerbFault>> {
  const z = ask.flags.z !== undefined ? Number(ask.flags.z) : 11;
  if (!(z > 0 && z < 40 && Number.isFinite(z))) {
    return failed({ kind: 'usage', say: 'Supply --z between 0 and 40.' });
  }
  const address = ask.flags.address ?? ask.args[0] ?? ask.address;
  const loaded = await earlySoon();
  if (!loaded.ok) return failed({ kind: 'not-loaded', face: 'primordial', why: loaded.error.message });
  const sky = catalogueOf(ask.seed);
  const recordResult = address
    ? gasRecordFromAddress(sky, ask.seed, address, z)
    : gasRecordNear(sky, ask.seed, [0, 0, 0], z);
  if (!recordResult.ok) return recordResult;
  const record = recordResult.value;
  const solved = solveGasVolume(record, 48);
  const acrossMpc = record.block.acrossMpc ?? (record.block.acrossKpc! * 1e-3 * (1 + record.redshift));
  return succeeded({
    address: record.address,
    seed: record.seed,
    redshift: record.redshift,
    boxAcrossMpc: acrossMpc,
    meanFrontMpc: solved.meanFrontBox * acrossMpc,
    maxFrontMpc: solved.maxFrontBox * acrossMpc,
    photonsPerS: record.ionising.photonsPerS,
    units: { boxAcrossMpc: 'cMpc', meanFrontMpc: 'cMpc', maxFrontMpc: 'cMpc', photonsPerS: 's^-1' },
  });
}

export async function earlyFlightAsked(ask: PrimordialVerbAsk): Promise<Result<object, PrimordialVerbFault>> {
  const steps = ask.flags.steps !== undefined ? Number(ask.flags.steps) : 12;
  if (!(Number.isInteger(steps) && steps >= 2 && steps <= 256)) {
    return failed({ kind: 'usage', say: 'Supply --steps as an integer between 2 and 256.' });
  }
  const waypoints = homeToFirstLight(steps, ask.how);
  if (!waypoints.ok) return waypoints;
  return succeeded({
    steps: waypoints.value.length,
    waypoints: waypoints.value,
    units: { distanceMpc: 'cMpc', ageGyr: 'Gyr', skyTemperatureK: 'K', neutralFraction: 'share' },
  });
}

export async function primordialDoctor(ask: PrimordialDoctorAsk, take?: Take): Promise<PrimordialDoctorLine> {
  const wall = firstLightAt(ask.moment, ask.how);
  if (!wall.ok) {
    return { of: 'primordial', state: 'fails', says: timeLimitWords(wall.error), next: 'first-light' };
  }
  const faceNotes: string[] = [];
  let state: PrimordialDoctorLine['state'] = 'healthy';
  if (take) {
    for (const name of ['ages', 'light', 'galaxy', 'star-tree'] as const) {
      const got = await take(name);
      if (!got.ok && (got.error.kind === 'not-loaded' || got.error.kind === 'circle')) {
        state = 'fails';
        faceNotes.push(sayFault(got.error));
      } else faceNotes.push(`${name}: ${got.ok ? 'ready' : got.error.kind}`);
    }
  }
  const faceSummary = faceNotes.length ? ` (${faceNotes.join(', ')})` : '';
  const firstLight = wall.value
    ? `First light at ${wall.value.radiusMpc.toFixed(1)} Mpc, ${wall.value.observedTemperatureK.toFixed(4)} K`
    : 'Before first light';
  const next = wall.value && state === 'healthy' ? 'early-flight --steps 8' : 'first-light';
  return { of: 'primordial', state, says: firstLight + faceSummary, next };
}
