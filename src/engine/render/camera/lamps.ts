import { each } from '../../../core/math/geometry/components';
import { cross, dot, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { airPart } from '../volume/air/part';
import { FRAME_POINT_WORDS, type Projection } from '../picture/contract';
import { PRIM_KIND, type PackedMatter } from '../picture/pack';
import type { Sight } from '../picture/projection';
import { MOST_GLANCED } from './meter/glance.gpu';
import type { LampSeen } from './picture-chain.gpu';

export type LightRows = Pick<PackedMatter, 'lampCount' | 'primIndex' | 'primitives' | 'pointLists' | 'ownEntries'>;
export interface LampInScene extends LampSeen { readonly id: string; readonly inView: boolean }

// source: ESTIMATE: past 80 degrees from the gaze brow, nose and cheek keep a lamp from the eye
const FURTHEST_COS = Math.cos((80 * Math.PI) / 180);
const MOST_BESIDE = 4;

interface Lamp { readonly id: string; readonly atM: Vector3; readonly wattsPerM2: Vector3; readonly radiusM: number }
interface Ball { readonly atM: Vector3; readonly radiusM: number }

class Brightest {
  readonly lamps: (Lamp & { readonly sum: number })[] = [];
  constructor(private readonly most: number) {}
  get least(): number { return this.lamps.length < this.most ? 0 : this.lamps[this.most - 1]!.sum; }
  add(lamp: Lamp): void {
    const sum = lamp.wattsPerM2[0] + lamp.wattsPerM2[1] + lamp.wattsPerM2[2];
    if (!(sum > this.least)) return;
    const from = this.lamps.findIndex(one => one.sum < sum);
    this.lamps.splice(from < 0 ? this.lamps.length : from, 0, { ...lamp, sum });
    this.lamps.length = Math.min(this.lamps.length, this.most);
  }
}

const apart = (a: Vector3, b: Vector3) => len(cross(a, b)) / (len(a) * len(b));
const hides = (ball: Ball, lamp: Lamp): boolean => {
  const distanceM = len(lamp.atM), toward = scale(lamp.atM, 1 / distanceM), along = dot(ball.atM, toward);
  return along > 0 && along < distanceM - ball.radiusM && len(cross(ball.atM, toward)) < ball.radiusM;
};

export function lampsInScene({ lampCount, primIndex, primitives, pointLists, ownEntries = primIndex.length }: LightRows, sightOf: (frame: number) => Sight, { width, height, focalPx }: Projection): readonly LampInScene[] {
  const words = new Uint32Array(primitives.buffer, primitives.byteOffset, primitives.length);
  const vector = (at: number): Vector3 => [primitives[at]!, primitives[at + 1]!, primitives[at + 2]!];
  const reach = Math.hypot(width / 2, height / 2, focalPx) / focalPx;
  const inside = ([x, y, z]: Vector3) => z > 0 && Math.abs((focalPx * x) / z) <= width / 2 && Math.abs((focalPx * y) / z) <= height / 2;
  const inView = new Brightest(MOST_GLANCED * 3), beside = new Brightest(MOST_BESIDE * 3), balls: Ball[] = [];
  const add = (id: string, atM: Vector3, wattsPerM2: Vector3, radiusM: number) => {
    if (inside(atM)) inView.add({ id, atM, wattsPerM2, radiusM });
    else if (atM[2] > FURTHEST_COS * len(atM)) beside.add({ id, atM, wattsPerM2, radiusM });
  };
  for (let i = 0; i < lampCount; i++) {
    const at = 8 * i, given = vector(at), light = vector(at + 4), direction = primitives[at + 3] === 1, distanceM = len(given);
    add(`lamp ${words[at + 7] || i}`, direction ? scale(given, 1e30) : given, direction ? light : scale(light, 1 / (4 * Math.PI * distanceM) / distanceM), 0);
  }
  const sights = new Map<number, Sight>();
  const inFrame = (frame: number, point: Vector3, unitM: number): Vector3 => {
    let sight = sights.get(frame);
    if (!sight) sights.set(frame, sight = sightOf(frame));
    return scale(sight.camera(sub(point, sight.eye)), unitM);
  };
  const point = (rows: Float32Array, marks: Uint32Array, at: number, offset: number) => {
    const from = (k: number): Vector3 => [rows[k]!, rows[k + 1]!, rows[k + 2]!];
    const atM = inFrame(marks[at + 9]! & 0x3fffffff, from(at), rows[at + 8]!), distanceM = len(atM), perM2 = rows[at + 11]! / distanceM / distanceM;
    if (atM[2] <= 0 || (rows[at + 4]! + rows[at + 5]! + rows[at + 6]!) * perM2 <= Math.min(inView.least, beside.least)) return;
    add(`row ${offset}`, atM, scale(from(at + 4), perM2), rows[at + 3]!);
  };
  for (const { first, rows } of pointLists ?? []) {
    const marks = new Uint32Array(rows.buffer, rows.byteOffset, rows.length);
    for (let at = 0; at < rows.length; at += FRAME_POINT_WORDS) point(rows, marks, at, first + at / 4);
  }
  for (let i = 0; i < ownEntries; i++) {
    const entry = primIndex[i]!, kind = entry >>> 28, offset = entry & 0x0fffffff, at = 4 * offset;
    if (kind === PRIM_KIND.framePoint) point(primitives, words, at, offset);
    else if (kind === PRIM_KIND.point) add(`row ${offset}`, vector(at), vector(at + 4), primitives[at + 3]!);
    else if (kind === PRIM_KIND.surfaceSphere) {
      const atM = vector(at), radiusM = primitives[at + 3]!, sr = Math.PI * (radiusM / len(atM)) ** 2;
      if (primitives[at + 4]! > 0) add(`row ${offset}`, atM, scale(vector(at + 4), sr), radiusM);
      balls.push({ atM, radiusM });
    } else if (kind === PRIM_KIND.atmosphere) balls.push({ atM: vector(at), radiusM: primitives[at + 3]! });
    else if (kind === PRIM_KIND.customVolume && words[at + 6] === airPart.hookId) {
      const edge = primitives[at + 3]!, unitM = primitives[at + 4]!;
      balls.push({ atM: inFrame(words[at + 5]!, each(k => primitives[at + k]! + edge / 2), unitM), radiusM: (edge / 2) * unitM - primitives[at + 11]! * 1e3 });
    }
  }
  const pixelRad = 1 / focalPx, seen = (lamp: Lamp, isIn: boolean): LampInScene => {
    const { id, atM: [x, y, z], radiusM, wattsPerM2 } = lamp, distanceM = Math.hypot(x, y, z), radiusRad = Math.min(1, radiusM / distanceM);
    const u = width / 2 + (focalPx * x) / z, v = height / 2 + (focalPx * y) / z, point = radiusRad * focalPx * reach <= 1;
    return { id, inView: isIn, xPx: point ? Math.floor(u) : u - 0.5, yPx: point ? Math.floor(v) : v - 0.5, depthM: distanceM, wattsPerM2, radiusRad };
  };
  const single = (lamps: readonly Lamp[]) => lamps.reduce<Lamp[]>((kept, lamp) => {
    const twin = kept.findIndex(one => apart(one.atM, lamp.atM) < 2 * pixelRad);
    if (twin < 0) kept.push(lamp);
    else kept[twin] = { ...kept[twin]!, radiusM: Math.max(kept[twin]!.radiusM, lamp.radiusM) };
    return kept;
  }, []);
  return [
    ...single(inView.lamps).slice(0, MOST_GLANCED).map(lamp => seen(lamp, true)),
    ...single(beside.lamps).filter(lamp => !balls.some(ball => hides(ball, lamp))).slice(0, MOST_BESIDE).map(lamp => seen(lamp, false)),
  ];
}
