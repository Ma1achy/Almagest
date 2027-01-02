import { bodyOf } from '../../../src/makers/life/creatures/face';
import { getBaseBodyDesign } from '../../../src/makers/life/creatures/growth/bases';
import type { FleshStrand } from '../../../src/makers/life/creatures/growth/bases/design';
import { dressShape } from '../../../src/makers/life/creatures/skin/dress';
import type { Shape } from '../../../src/makers/life/creatures/skin/lines';
import { shapeOf } from '../../../src/makers/life/creatures/skin/shape';
import { compileBody } from '../../../src/makers/shared/motion/record';

const ROUGH = 3.2, KEPT = 1e6;
interface Drawn { readonly p: { readonly a: ArrayLike<number> }; readonly f: { readonly a: ArrayLike<number> }; readonly nv: number; readonly nt: number }
export function openEdges(mesh: readonly Drawn[]): number {
  const edges = new Map<string, number>();
  for (const { p: { a: p }, f: { a: f }, nt } of mesh) for (let t = 0; t < 3 * nt; t += 3) {
    const at = [0, 1, 2].map(k => [0, 1, 2].map(c => Math.round(p[3 * f[t + k]! + c]! * KEPT)).join());
    for (const [a, b] of [[at[0]!, at[1]!], [at[1]!, at[2]!], [at[2]!, at[0]!]] as const) if (a !== b) { const key = a < b ? `${a}|${b}` : `${b}|${a}`; edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1)); }
  }
  return [...edges.values()].filter(n => n !== 0).length;
}

export function longest(mesh: readonly Drawn[]): number {
  const long = mesh.flatMap(({ p: { a: p }, f: { a: f }, nt }) => Array.from({ length: 3 * nt }, (_, i) => {
    const a = 3 * f[i]!, b = 3 * f[i % 3 === 2 ? i - 2 : i + 1]!;
    return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
  })).sort((a, b) => a - b);
  return long.at(-1)! / long[long.length >> 1]!;
}

type Spot = readonly [number, number, number];
interface Slice { readonly at: Spot; readonly side: Spot; readonly up: Spot; readonly wide: number; readonly high: number }
const less = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Spot, b: Spot) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function slicesOf({ flesh }: Shape, strands: readonly FleshStrand[]): Slice[][] {
  const at = new Map(flesh!.joints.map(([id, , restM]) => [id, restM] as const));
  return strands.map(({ stations }) => stations.map(({ joints: [id], fromM: [from], side, up, wideM, highM }) => {
    const rest = at.get(id)!;
    return { at: [0, 1, 2].map(k => rest[k]! + from[k]! * flesh!.scale) as unknown as Spot, side, up, wide: wideM * flesh!.scale, high: highM * flesh!.scale };
  }));
}
function awayM(at: Spot, all: readonly (readonly Slice[])[]): number {
  let least = Infinity;
  for (const slices of all) for (const { at: middle, side, up, wide, high } of slices) {
    const q = less(at, middle), far = Math.hypot(...q), off = Math.sqrt((dot(q, side) / wide) ** 2 + (dot(q, up) / high) ** 2 + Math.max(0, far ** 2 - dot(q, side) ** 2 - dot(q, up) ** 2) / Math.max(wide, high) ** 2);
    least = Math.min(least, off <= 1 ? 0 : far * (1 - 1 / off));
  }
  return least;
}
const isTail = ({ stations }: FleshStrand) => stations.some(({ joints: [id] }) => /tail/.test(id));
export function tailApart(shape: Shape, strands: readonly FleshStrand[]): boolean {
  const all = slicesOf(shape, strands), body = all.filter((_, i) => !strands[i]!.cut && !isTail(strands[i]!)), tails = all.filter((_, i) => !strands[i]!.cut && isTail(strands[i]!));
  const touches = (own: readonly Slice[], others: readonly (readonly Slice[])[]) => own.some(({ at, wide, high }) => awayM(at, others) <= Math.min(wide, high)), held = tails.filter(own => touches(own, body));
  for (let left = tails.filter(own => !held.includes(own)); left.length;) { const more = left.filter(own => touches(own, held)); if (!more.length) return true; held.push(...more); left = left.filter(own => !more.includes(own)); }
  return false;
}

export function skinOfBase(id: string) {
  const design = getBaseBodyDesign(id);
  if (!design.ok || !design.value.flesh) throw new Error(id);
  const { referenceMassKg: massKg, referenceHeightM: heightM, flesh: { strands } } = design.value, body = bodyOf({ id, seed: 2, baseId: id, massKg, heightM }), compiled = body.ok ? compileBody(body.value) : body;
  const shape = body.ok && compiled.ok ? shapeOf(body.value, compiled.value) : undefined;
  if (!shape) throw new Error(id);
  const { scene: { mesh } } = dressShape(shape, { cell: ROUGH, hairs: 1e-5, plain: true });
  // source: the eyes are bowls of their own with an open rim behind the lids: the skin is the largest net
  return { shape, strands, drawn: [(mesh as unknown as readonly Drawn[]).reduce((most, one) => one.nt > most.nt ? one : most)] };
}
