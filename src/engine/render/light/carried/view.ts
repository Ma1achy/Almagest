import { add, cross, dot, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';

export interface CarriedBody {
  readonly slot: number;
  readonly address: string;
  readonly way: Vector3;
  readonly distanceM: number;
  readonly axes: readonly Vector3[];
  readonly solidM: number;
  readonly glowWm2Sr: Vector3;
}
export interface CarriedView { readonly width: number; readonly height: number; readonly focalPx: number; readonly bodies: readonly CarriedBody[] }

// source: OURS, less than a quarter of a pixel and a tenth of a per mille nearer is the same picture, in whatever frame the eye stands
const MOVED_PX = .25, MOVED_SHARE = 1e-4;
export function sameView(a: CarriedView, b: CarriedView): boolean {
  const near = (one: readonly number[], other: readonly number[]) => one.every((x, i) => Math.abs(x - other[i]!) * a.focalPx < MOVED_PX);
  return a.width === b.width && a.height === b.height && a.focalPx === b.focalPx && a.bodies.length === b.bodies.length
    && a.bodies.every((body, i) => {
      const other = b.bodies[i]!;
      return body.address === other.address && near(body.way, other.way) && body.axes.every((axis, k) => near(axis, other.axes[k]!))
        && Math.abs(body.distanceM - other.distanceM) < MOVED_SHARE * body.distanceM;
    });
}

const ALONG = .999;
// source: OURS, the way to a body and its pole stand in the picture however the body spins; seen along the pole its first axis takes its place
function standsIn(body: CarriedBody, axis: number): readonly Vector3[] {
  const { way } = body, up = body.axes[axis]!, across = unit(sub(up, scale(way, dot(up, way))));
  return [way, across, cross(way, across)];
}
const limbOf = ({ distanceM, solidM }: CarriedBody) => solidM / Math.sqrt(Math.max(1e-6 * solidM * solidM, (distanceM - solidM) * (distanceM + solidM)));

export interface Turn { readonly rows: readonly Vector3[]; readonly wider: number }
export function turnBack(then: CarriedBody, now: CarriedBody): Turn {
  const axis = [then, now].some(({ way, axes }) => Math.abs(dot(way, axes[2]!)) > ALONG) ? 0 : 2, a = standsIn(then, axis), b = standsIn(now, axis);
  return { rows: [0, 1, 2].map(k => [0, 1, 2].map(c => a.reduce((sum, one, i) => sum + one[k]! * b[i]![c]!, 0)) as Vector3), wider: limbOf(then) / limbOf(now) };
}

export const bodyIn = ({ bodies }: CarriedView, address: string): CarriedBody | undefined => bodies.find(body => body.address === address);
export function placeThen(then: CarriedView, now: CarriedView, address: string): ((way: Vector3) => readonly [column: number, line: number] | undefined) | undefined {
  const before = bodyIn(then, address), body = bodyIn(now, address);
  if (!before || !body) return undefined;
  const { rows: [x, y, z], wider } = turnBack(before, body);
  return way => {
    const turned: Vector3 = [dot(x!, way), dot(y!, way), dot(z!, way)], ahead = dot(turned, before.way);
    if (ahead <= 0) return undefined;
    const at = add(before.way, sub(scale(turned, 1 / ahead), before.way), wider);
    return at[2] > 0 ? [then.width / 2 + then.focalPx * at[0] / at[2], then.height / 2 + then.focalPx * at[1] / at[2]] : undefined;
  };
}

export const CARRIED_FLOATS = 24, CARRY_BYTES = 48;
export function carriedRows(then: CarriedView, now: CarriedView, emitterOf: (address: string) => number): Float32Array<ArrayBuffer> {
  const both = now.bodies.flatMap(body => { const before = bodyIn(then, body.address); return before ? [{ body, before }] : []; });
  const rows = new Float32Array(CARRIED_FLOATS * both.length), words = new Uint32Array(rows.buffer);
  both.forEach(({ body, before }, i) => {
    const { rows: [x, y, z], wider } = turnBack(before, body), at = CARRIED_FLOATS * i;
    rows.set([...x!, wider, ...y!, body.distanceM / before.distanceM, ...z!, limbOf(body), ...before.way, 0, ...body.way, body.distanceM, ...body.glowWm2Sr], at);
    words[at + 15] = before.slot;
    words[at + 23] = emitterOf(body.address);
  });
  return rows;
}

export interface CarrySlice { readonly width: number; readonly height: number; readonly rowStart: number; readonly joins: boolean; readonly aside: readonly [right: number, down: number] }
export function carryWords(then: CarriedView, now: CarriedView, bodies: number, { width, height, rowStart, joins, aside }: CarrySlice): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(CARRY_BYTES / 4);
  words.set([width, height, then.width, then.height]);
  new Float32Array(words.buffer).set([...aside, now.focalPx, then.focalPx], 4);
  words.set([bodies, rowStart, Number(joins), Number(sameView(then, now))], 8);
  return words;
}
