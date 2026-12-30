import { texelM } from '../../../../core/math/geometry/cube';
import { dot, len } from '../../../../core/math/vec';
import { atPlace } from '../../../../engine/run/fields/addressed';
import { sayFault, type Take } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import { patchOf } from './ground/ask';

export interface GroundDoctorAsk {
  readonly address: string | null;
  readonly moment: Moment;
}
export interface GroundDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

export async function groundDoctor({ address, moment }: GroundDoctorAsk, take?: Take): Promise<GroundDoctorLine> {
  const of = 'ground';
  const where = placeParts(address ?? '');
  if (!address || !take || !where.ok || !where.value.body)
    return { of, state: 'late', says: 'Choose a world or a ground tile to check its surface.' };
  const opened = await atPlace(take, 'ground', { address, moment });
  if (!opened.ok) return { of, state: opened.error.kind === 'nothing-there' ? 'late' : 'fails', says: sayFault(opened.error) };
  const { radiusM } = opened.value;
  const tile = where.value.ground;
  const direction = tile ? patchOf(radiusM, tile.face, tile.level, tile.i, tile.j).mid : [1, 0, 0] as [number, number, number];
  const cellM = tile ? texelM(radiusM, tile.level) : 2;
  const next = ['landforms', address, ...direction, cellM].join(' ');
  const sample = opened.value.at({ direction, cellM });
  if (!sample.ok) return { of, state: sample.error.kind === 'part-not-in-yet' ? 'late' : 'fails', says: sayFault(sample.error), next };
  const { heightM, normal, forms } = sample.value;
  if (!Number.isFinite(heightM) || !Number.isFinite(len(normal)) || !(dot(normal, direction) > 0))
    return { of, state: 'fails', says: 'Ground is invalid. Supply a finite height and outward normal.', next };
  for (const form of forms ?? []) {
    for (const part of form.parts ?? []) {
      if (part.heightChangeM === undefined) continue;
      if (!Number.isFinite(part.heightChangeM) || !Number.isFinite(part.widthM) || !(part.widthM! > 0) ||
        !Number.isFinite(part.ageGyr) || !(part.ageGyr! >= 0))
        return { of, state: 'fails', says: form.id + ' has incomplete relief. Supply the signed height and width in metres and age in billion years.', next };
    }
  }
  return { of, state: 'healthy', says: 'Ground height ' + heightM + ' m at ' + cellM + ' m resolution.', next };
}

