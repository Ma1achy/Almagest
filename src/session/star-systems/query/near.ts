import { len, sub, type Vector3 } from '../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Body, StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import type { VerbFault } from '../../plug/contract';
import { sceneOrbits } from '../placement';

export interface NearBody {
  readonly id: string;
  readonly name: string;
  readonly kind: Body['kind'];
  readonly distanceM: number;
}

export interface NearAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly bodies?: readonly Body[];
  readonly system?: StarSystem;
  readonly moment: Moment;
  readonly systemEyeM?: Vector3;
  readonly spherePositions?: ReadonlyMap<string, { readonly position: Vector3; readonly radiusM: number }>;
}

export function nearBodies(ask: NearAsk): Result<NearBody[], VerbFault> {
  const { bodies, system, moment, args, flags, systemEyeM, spherePositions } = ask;
  if (!bodies) return failed({ kind: 'usage', say: 'Visit a star first with go star' });
  const kind = (args[0] ?? flags.kind)?.toLowerCase();
  const maxDistanceM = flags.distance !== undefined ? Number(flags.distance) : undefined;
  if (maxDistanceM !== undefined && (!Number.isFinite(maxDistanceM) || maxDistanceM < 0)) {
    return failed({ kind: 'usage', say: 'Give --distance as a non-negative number in metres' });
  }
  const eyeM: Vector3 = systemEyeM ?? [0, 0, 0];
  const orbits = system ? sceneOrbits(system, moment) : undefined;
  const rows: NearBody[] = [];
  for (const body of bodies) {
    if (kind && body.kind.toLowerCase() !== kind) continue;
    const sphere = spherePositions?.get(body.id);
    const centerM = sphere?.position ?? (orbits?.where.has(body.id) ? orbits.positionM(body.id) : undefined);
    if (!centerM) return failed({ kind: 'outside-law', law: 'orbits', says: `No scene orbit position for body ${body.id}` });
    const radiusM = sphere?.radiusM ?? body.radius;
    const distanceM = Math.max(0, len(sub(centerM, eyeM)) - radiusM);
    if (maxDistanceM !== undefined && distanceM > maxDistanceM) continue;
    rows.push({ id: body.id, name: body.name, kind: body.kind, distanceM });
  }
  rows.sort((a, b) => a.distanceM - b.distanceM || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return succeeded(rows);
}
