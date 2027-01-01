import { grow, bonesOf, limbs, type Axis, type Plan } from '../../fauna/plans/anatomy';
import { wear, type Cover } from '../../fauna/plans/cover';
import { Scene, type Hold, type Vector3 } from '../../fauna/plans/kit';
import { broken } from '../../../../core/result';
import type { GrownStrand, Limb } from '../../fauna/plans/anatomy';
import { add as mad, mix, unit } from '../../../../core/math/vec';
import { getBaseBodyDesign } from '../growth/bases';
import type { BaseFlesh } from '../growth/bases/design';
import type { Line, Shape } from './lines';

const TASK: Readonly<Partial<Record<Line['role'], Axis['does']>>> = { trunk: 'trunk', neck: 'neck', head: 'head', leg: 'bear', arm: 'reach', tail: 'steer', wing: 'sail' };
// source: ESTIMATE, a skin of cells a hundred and sixtieth of the body long keeps the shape of a hoof on a horse
export const CELLS_LONG = 160;
const IRIS: Vector3 = [0.075, 0.042, 0.02], IRIS_IN: Vector3 = [0.03, 0.016, 0.008];

export function planOf({ id, longM, lines, eyes }: Shape): Plan {
  return {
    name: id, density: 1000, cell: longM / CELLS_LONG, flesh: [],
    axes: lines.map(({ role, on, pointsM, wideM, deepM }, i): Axis => ({
      id: `line ${i}`, does: TASK[role] ?? 'none', ...on >= 0 && { on: `line ${on}`, at: 0.5 }, ...on < 0 && { root: [...pointsM[0]!] },
      pieces: pointsM.slice(1).map((): Axis['pieces'][number] => [1, 0]), soft: 0.6, w: [...wideM], d: [...deepM], hide: role === 'head' ? 'face' : 'body',
      join: 0.8 * Math.min(wideM[0]!, deepM[0]!),
    })),
    eyes: eyes.map(({ on, share, roundDeg, radiusM, pair }) => ({ on: `line ${on}`, at: share, round: roundDeg, r: radiusM, out: 0.3, open: 0.75, wide: 1, lid: 0.12, iris: IRIS, iris2: IRIS_IN, pupil: 0.5, pair })),
  };
}

const FUR_THICK = 5e-5;
// source: ESTIMATE, at most so many strands stand for all the hairs of a body, each wider by the root of what it stands for
export const HAIRS_MOST = 300_000;
// source: ESTIMATE, a mouth and a lid are some three times as fine as the smallest muscle seen on the trunk
const FACE_REACH = 0.68, FACE_FINER = 3;
const LONG_HAIRS = 30_000, LONG_WIDE = 0.0011;
function coverOf(shape: Shape): Cover {
  const { coat, longM } = shape;
  const { word, pattern, back, belly, thicknessM, gloss, translucency } = coat, scaleM = longM / 90;
  const furred = word === 'fur' || word === 'felt', dark = back.map(v => (pattern === 'mottled' ? 0.72 : 0.45) * v) as Vector3;
  return {
    back: [...back], belly: [...belly], under: 0.35, pebble: furred ? 0.002 : 0.35 * scaleM, bump: furred ? 0.35 : 0.8, crease: furred ? 0.2 : 0.45, gloss: 0.4 * gloss, thin: translucency,
    ...(word === 'plate' || word === 'shell' || word === 'chitin') && { horn: 0.7 },
    ...pattern === 'banded' || pattern === 'striped' || pattern === 'ringed' ? { mark: dark, rings: [9, 0.4, 0.5] as [number, number, number] }
      : (pattern === 'spotted' || pattern === 'mottled') && { mark: dark, blots: [(pattern === 'mottled' ? 9 : 4) * scaleM, 0.34, 1.4] as [number, number, number] },
    ...furred && { fur: { L: thicknessM, n: 0, w: FUR_THICK, lift: 0.22, clump: 0.14, tip: [1.2, 1.18, 1.14] } },
  };
}

// source: ESTIMATE, a sheet thinner than the diagonal of a cell falls into holes
const CELLS_COARSER = 2, LEAST_CELLS = 0.87, HOLLOW_CELLS = 2;
interface Fleshed { readonly strands: readonly GrownStrand[]; readonly base: BaseFlesh }
function fleshOn({ flesh }: Shape, cellM: number, faceFiner: number): Fleshed | undefined {
  if (!flesh) return undefined;
  const base = getBaseBodyDesign(flesh.base), at = new Map(flesh.joints.map(([id, index, restM]) => [id, { index, restM }] as const));
  if (!base.ok || !base.value.flesh) return broken(`The body '${flesh.base}' has lost its flesh`);
  const { scale } = flesh, made = base.value.flesh, leastM = (hide: string, cut: boolean) => cut ? 0 : LEAST_CELLS * cellM * made.cellM * scale / (hide === 'face' ? faceFiner : 1);
  const strands = made.strands.flatMap(({ hide, blendM, slackM, cut, stations }): GrownStrand[] => {
    // source: ESTIMATE, a hollow narrower than two cells tears the skin instead of shaping it
    if (cut && 2 * Math.max(...stations.map(({ wideM, highM }) => Math.min(wideM, highM))) < HOLLOW_CELLS * cellM * made.cellM / (hide === 'face' ? faceFiner : 1)) return [];
    const st = stations.flatMap(({ joints: [a, b], share, fromM: [fromA, fromB], side, up, wideM, highM, square }) => {
      const first = at.get(a), then = at.get(b);
      if (!first || !then) return [];
      const place = (joint: typeof first, from: typeof fromA): Vector3 => mad([...joint.restM], [...from], scale);
      return [{ p: mix(place(first, fromA), place(then, fromB), share), s: [...side] as Vector3, u: [...up] as Vector3, t: [1, 0, 0] as Vector3, w: Math.max(leastM(hide, cut), wideM * scale), d: Math.max(leastM(hide, cut), highM * scale), square, b: [first.index, then.index] as [number, number], bw: share }];
    });
    for (let i = 0; i < st.length; i++) st[i]!.t = unit([0, 1, 2].map(k => st[Math.min(st.length - 1, i + 1)]!.p[k]! - st[Math.max(0, i - 1)]!.p[k]!) as Vector3);
    return st.length > 1 ? [{ hide, k: blendM * scale, slack: slackM * scale, carve: cut, n: 2, st }] : [];
  });
  return { strands, base: made };
}

export interface Dress { readonly scene: Scene }
export function dressShape(shape: Shape, fine: { readonly cell: number; readonly hairs: number; readonly plain?: boolean }): Dress {
  const flesh = fleshOn(shape, CELLS_COARSER * fine.cell, fine.plain ? 1 : FACE_FINER), sketch = planOf(shape), eye = flesh?.base.eye, scale = shape.flesh?.scale ?? 1;
  const jointOf = shape.lines.flatMap(line => line.bones.map(bone => bone.joint)), index = eye && shape.flesh!.joints.find(([id]) => id === eye.on)?.[1];
  const on = shape.lines.findIndex(line => line.bones[0]!.joint === index);
  const plan: Plan = !flesh ? sketch : { ...sketch, ...on >= 0 && { fine: [{ on: `line ${on}`, at: 0.5, r: FACE_REACH * shape.lines[on]!.pointsM.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - shape.lines[on]!.pointsM[i]![k]!)), 0), k: FACE_FINER }] }, axes: sketch.axes.map(axis => ({ ...axis, hidden: true })), eyes: !eye || on < 0 ? [] : sketch.eyes?.slice(0, 1).map(known => {
    const { wideM, deepM } = shape.lines[on]!, k = Math.round(eye.share * (wideM.length - 1)), round = eye.roundDeg * Math.PI / 180;
    const surface = 1 / Math.hypot(Math.sin(round) / wideM[k]!, Math.cos(round) / deepM[k]!), r = eye.radiusM * scale;
    return { ...known, on: `line ${on}`, at: eye.share, round: eye.roundDeg, r, out: 0.5 + (eye.awayM * scale - surface) / r, pair: eye.pair, open: 0.62, wide: 0.95 };
  }) };
  const cell = (flesh ? CELLS_COARSER * flesh.base.cellM * scale : plan.cell) * fine.cell;
  const bodies: Limb[] = limbs(plan, (_key, _joints, limb) => shape.lines[Number(limb.a.id.slice(5))]!.pointsM.map((p): Vector3 => [...p]));
  // source: skin.rs names the bones of a point by number; those of the lines follow the joints'
  const joints = shape.flesh?.joints.length ?? 0;
  if (flesh) for (const limb of bodies) for (const station of limb.st) station.b = [joints + station.b[0], joints + station.b[1]];
  const skin = grow({ ...plan, cell }, { cell, limbs: bodies, plain: fine.plain, ...flesh && { flesh: flesh.strands } }), scene = new Scene();
  const cover = coverOf(shape), skinM2 = areaM2(skin.rec, skin.tri);
  if (cover.fur) cover.fur = { ...cover.fur, n: HAIRS_MOST / skinM2, w: Math.max(FUR_THICK, 0.55 * Math.sqrt(skinM2 / (HAIRS_MOST * Math.max(0.02, fine.hairs))) * 0.12) };
  const longM = flesh?.base.long ?? {}, hung = (name: string, dense: number): Cover => ({ ...cover, back: cover.back.map(v => 0.35 * v) as Vector3, belly: cover.back.map(v => 0.35 * v) as Vector3,
    fur: { L: (longM[name] ?? 0.02) * scale, n: dense * LONG_HAIRS / skinM2, w: LONG_WIDE, lift: name === 'mane' ? 0.9 : -0.12, clump: 0.12, tip: [1.1, 1.08, 1.05] } });
  if (cover.fur && longM.body) cover.fur.L = longM.body * scale;
  if (fine.plain) delete cover.fur;
  wear(scene, { P: plan, S: skin, B: bonesOf(bodies) }, { body: cover, ...!fine.plain && longM.tail && { tail: hung('tail', 14) }, ...!fine.plain && longM.mane && { mane: hung('mane', 60) }, horn: { ...cover, back: cover.back.map(v => 0.25 * v) as Vector3, belly: cover.back.map(v => 0.25 * v) as Vector3, horn: 0.8, gloss: 0.45, fur: undefined }, face: { ...cover, ...cover.fur && { fur: { ...cover.fur, L: 0.35 * cover.fur.L } } } }, undefined, { seed: 1, hairs: fine.hairs, soil: [0.2, 0.155, 0.11] });
  const carried = (hold: Hold | Float32Array) => { const out = hold as number[]; for (let i = 0; i < out.length; i += 2) out[i] = flesh && out[i]! < joints ? out[i]! : jointOf[out[i]! - joints] ?? 0; };
  for (const mesh of scene.mesh) carried(mesh.hold);
  for (const rod of scene.rods) carried(rod.hold);
  return { scene };
}

const REC = 32;
function areaM2(rec: Float32Array, tri: Uint32Array): number {
  let sum = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t]! * REC, tri[t + 1]! * REC, tri[t + 2]! * REC];
    const u = [0, 1, 2].map(k => rec[b + k]! - rec[a + k]!), v = [0, 1, 2].map(k => rec[c + k]! - rec[a + k]!);
    sum += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  }
  return sum;
}
