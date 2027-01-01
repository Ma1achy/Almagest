import { broken } from '../../../../core/result';
import { atTime, through } from '../../../../core/physics/orbits/conic';
import { rotate } from '../../../../core/math/vec';
import type { Quat } from '../../../../core/physics/matter/types';
import flights from './legs.json';

type Vector3 = [number, number, number];
type Row = readonly number[];
interface Leg { readonly bodies: readonly string[]; readonly down: boolean; readonly knots: readonly Row[] }
export interface Flown {
  readonly radiusM: number; readonly gravityM3S2: number; readonly turnMS: number;
  readonly centres: Readonly<Record<string, Row>>; readonly legs: readonly Leg[];
}
export const FLOWN: Readonly<Record<string, Flown>> = flights;
export interface BodyPose { readonly atM: Vector3; readonly turned: Quat }

const three = (row: Row, from: number): Vector3 => [row[from]!, row[from + 1]!, row[from + 2]!];
const quat = (row: Row): Quat => [row[7]!, row[8]!, row[9]!, row[10]!];
const plus = (a: Vector3, b: Vector3): Vector3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export function between(a: Row, b: Row, t: number): BodyPose {
  const spanS = b[0]! - a[0]!, s = spanS > 0 ? (t - a[0]!) / spanS : 0, s2 = s * s, s3 = s2 * s;
  const at = (i: number) => (2 * s3 - 3 * s2 + 1) * a[1 + i]! + (s3 - 2 * s2 + s) * spanS * a[4 + i]! + (3 * s2 - 2 * s3) * b[1 + i]! + (s3 - s2) * spanS * b[4 + i]!;
  const p = quat(a), q = quat(b), same = p.reduce((sum, x, i) => sum + x * q[i]!, 0) < 0 ? -1 : 1;
  const mixed = (i: 0 | 1 | 2 | 3) => p[i] * (1 - s) + q[i] * s * same, l = Math.hypot(mixed(0), mixed(1), mixed(2), mixed(3));
  return { atM: [at(0), at(1), at(2)], turned: [mixed(0) / l, mixed(1) / l, mixed(2) / l, mixed(3) / l] };
}

function legAt({ legs }: Flown, body: string, t: number): Leg {
  const own = legs.filter(leg => leg.bodies.includes(body)).sort((a, b) => a.knots[0]![0]! - b.knots[0]![0]!);
  return own.filter(leg => leg.knots[0]![0]! <= t).at(-1) ?? own[0] ?? broken(`No flight carries '${body}'`);
}

export function bodyPose(flight: Flown, body: string, t: number): BodyPose {
  const { knots, down } = legAt(flight, body, t), first = knots[0]!, last = knots.at(-1)!;
  const centre = three(flight.centres[body] ?? broken(`'${body}' has no centre`), 0);
  const seated = ({ atM, turned }: BodyPose): BodyPose => ({ atM: plus(atM, [...rotate(turned, centre)]), turned });
  if (t <= first[0]!) return seated({ atM: three(first, 1), turned: quat(first) });
  if (t < last[0]!) {
    const i = knots.findIndex(knot => knot[0]! > t);
    return seated(between(knots[i - 1]!, knots[i]!, t));
  }
  const pose = seated({ atM: three(last, 1), turned: quat(last) }), afterS = t - last[0]!;
  if (down) {
    const half = flight.turnMS / flight.radiusM * afterS / 2, ground: Quat = [0, Math.sin(half), 0, Math.cos(half)];
    const [x, y, z, w] = pose.turned, [, s, , c] = ground;
    return { atM: [...rotate(ground, pose.atM)], turned: [c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y] };
  }
  const orbit = through(flight.gravityM3S2, { r: three(last, 1), v: three(last, 4) }, 0);
  return seated({ atM: [...atTime(orbit, afterS).r], turned: pose.turned });
}
