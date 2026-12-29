import { shell, type Lines } from '../../architecture/buildings/hull';
import type { Mass } from '../../../kit/float';
import type { Fitting, Role } from '../../../kit/parts';

export interface Load extends Fitting {
  readonly massKg: number;
  readonly centreM: Mass['at'];
}

export function aboard(role: Role, id: string, massKg: number, centreM: Mass['at'], materialId?: string): Load {
  return { id, role, massKg, centreM, materialId, count: 1, needs: {}, gives: {} };
}

export function skinLoad(lines: Lines, wallM: number, materialId: string, frames: number) {
  const { name, m, at } = shell(lines, wallM, materialId, frames);
  return aboard('hull', name, m, at, materialId);
}

export function massOf({ id, massKg, centreM }: Load): Mass {
  return { m: massKg, at: centreM, name: id };
}
