import { direction as cubeDirection, texelM } from '../../../core/math/geometry/cube';
import { len } from '../../../core/math/vec';
import { unhandled } from '../../../core/result';
import { rockWallSurfaceSampleAt } from '../../../makers/land/terrain/rock-look/weathering';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import { rockWallFromFaces, wallPointsForPicture, wallSurfaceForPicture } from './adapter';

export interface RockWallDoctorAsk {
  readonly seed: number;
  readonly address: string | null;
  readonly moment: Moment;
}

export interface RockWallDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

function describeFault(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'not-in-yet': return `${fault.face} is not in yet.`;
    case 'part-not-in-yet': return `${fault.what} is not in yet.`;
    case 'nothing-there': return `Nothing found at ${fault.address} (${fault.what}).`;
    case 'outside-law': return `${fault.law}: ${fault.says}`;
    case 'off': return `${fault.face} is switched off by ${fault.giver}.`;
    case 'circle': return `Face loop: ${fault.path.join(' -> ')}.`;
    case 'not-loaded': return `${fault.face} is not loaded (${fault.why}).`;
    default: return unhandled(fault);
  }
}

export async function rockWallDoctor(ask: RockWallDoctorAsk, take?: Take): Promise<RockWallDoctorLine> {
  const of = 'Rock faces';
  const where = placeParts(ask.address ?? '');
  if (!ask.address || !take || !where.ok || !where.value.body) {
    return { of, state: 'late', says: 'Choose a world or ground tile to check its rock faces.' };
  }
  const tile = where.value.ground;
  const dir: [number, number, number] = tile
    ? cubeDirection(tile.face, (2 * (tile.i + 0.5)) / (2 ** tile.level) - 1, (2 * (tile.j + 0.5)) / (2 ** tile.level) - 1)
    : [1, 0, 0];
  const cellM = tile ? Math.max(0.05, texelM(6_371_000, tile.level)) : 1;
  const next = `rock-wall why ${ask.address} ${dir[0].toFixed(4)} ${dir[1].toFixed(4)} ${dir[2].toFixed(4)} ${cellM}`;

  const opened = await rockWallFromFaces(take, { address: ask.address, moment: ask.moment }, { direction: dir, cellM });
  if (!opened.ok) {
    const late = opened.error.kind === 'not-in-yet' || opened.error.kind === 'part-not-in-yet' || opened.error.kind === 'nothing-there';
    return { of, state: late ? 'late' : 'fails', says: describeFault(opened.error), next };
  }

  const { record, frame } = opened.value;
  const heightM = Math.min(record.wallHeightM * 0.4, 24);
  const fine = rockWallSurfaceSampleAt(record, 5, heightM, 0.05);
  const coarse = rockWallSurfaceSampleAt(record, 5, heightM, 50);
  const surf = wallSurfaceForPicture(record, 5, heightM, cellM, frame);
  const points = wallPointsForPicture(record, 0, 12, 1, 10, 0.1, frame);

  const invalidNumbers = !Number.isFinite(fine.outM) || !Number.isFinite(coarse.coarseLoweredOutM)
    || !Number.isFinite(len(surf.surface.normal)) || !(len(surf.surface.normal) > 0.5);
  const coarseViolated = coarse.coarseLoweredOutM > coarse.outM + 1e-6 || coarse.errorBoundM + 1e-6 < fine.errorBoundM;
  const badBank = points.some(pt => pt.bank.riseM < 0 || !Number.isFinite(pt.bank.riseM));

  if (invalidNumbers || coarseViolated || badBank) {
    return {
      of,
      state: 'fails',
      says: 'Rock face check failed: non-finite relief, normal, scree bank, or coarse-under-fine bound violated.',
      next,
    };
  }

  return {
    of,
    state: 'healthy',
    says: `${record.profileId} wall (${record.wallHeightM.toFixed(0)} m high, bed ${record.strata.bedThicknessM.toFixed(2)} m, overhang ${fine.weathering.overhangM.toFixed(2)} m, error bound ${coarse.errorBoundM.toFixed(2)} m at 50 m).`,
    next,
  };
}
