import { turnBy } from '../engine/level/stand';
import type { FlatScene } from '../engine/debug-picture/scene';
import type { Jobs } from '../engine/jobs';
import type { AnyKind, Quat } from '../engine/kind';
import { growAsk, growing, growKey, type GrowAsk } from '../engine/things/skeleton';
import type { Lines, Skeleton } from '../makers/skeleton';
import type { Vec3 } from '../core/camera/frames';

/** A plant in the picture whose own form is wanted. `at`: its place on the axes `axes` of a frame, from `offset`, in units of `metres`. */
export interface Plant { by?: string; kind: AnyKind; from: object; size: number; turn: Quat; at: Vec3; heightM: number; /** Pixels a metre at its distance. */ pxPerM: number; frame: number; offset: Readonly<Vec3>; axes: readonly Readonly<Vec3>[]; metres: number }

/** Lower than this a plant stays its mark, px; and how far its lines may be off, or how long wood be that is left out, px. */
export const MARK_PX = 24, MISSED_PX = 3;
/** Most lines in a picture; over it all plants lose their finest alike, and the smallest are marks again. Plants asked for at a time, the largest in the picture first; numbers that the grown ones may hold. */
const LINES = 24_000, PAST = 1 + 1e-9, ASKED = 24, HELD = 6_000_000;
/** By half the wood's width, m. */
export const WOOD = [{ fromM: .15, label: 'Wood over 30 cm', colour: 0xff2f5fa8 }, { fromM: .025, label: '5 to 30 cm', colour: 0xff5b93d8 }, { fromM: 0, label: 'Under 5 cm', colour: 0xffa9cdf0 }] as const;
export const LEAF = { label: 'Shoots', colour: 0xff62c46a }, CROWN = { label: 'Reach of the crown', colour: 0xff8a8a8a };
const RING = Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)] as const);

/** Plants as they really grew, the nearest and largest first; until one has grown it is its mark. */
export class Skeletons {
  private readonly source;
  private readonly held = new Map<string, Skeleton>();
  private readonly names = new WeakMap<object, string>();
  private weight = 0;
  /** Of this picture. */ drawn = 0; lines = 0; missing = 0;
  constructor(kinds: readonly AnyKind[], private readonly jobs: Jobs) { this.source = growing(kinds); }

  /** Draws those that have grown and gives back the others. */
  draw(out: FlatScene, plants: readonly Plant[]): Plant[] {
    const { jobs, source, held } = this;
    for (const { key, made } of jobs.take<Skeleton>(source, Infinity)) { held.set(key, made); this.weight += weightOf(made); }
    const waiting = new Map<string, { ask: GrowAsk; heightPx: number }>(), later: Plant[] = [], ready: { plant: Plant; skeleton: Skeleton }[] = [];
    for (const plant of plants) {
      const name = this.nameOf(plant), skeleton = held.get(name), heightPx = plant.heightM * plant.pxPerM;
      if (skeleton) { held.delete(name); held.set(name, skeleton); ready.push({ plant, skeleton }); continue; }
      later.push(plant);
      if (jobs.hopeless(name)) continue;
      const had = waiting.get(name);
      if (!had || had.heightPx < heightPx) waiting.set(name, { ask: growAsk(plant.kind, plant.from), heightPx });
    }
    this.missing = waiting.size;
    // Behind the ground and every mark, and before what no eye sees yet (jobs.ts PERHAPS_PX).
    for (const { ask, heightPx } of [...waiting.values()].sort((a, b) => b.heightPx - a.heightPx).slice(0, ASKED)) jobs.ask(source, 'skeleton', ask, 0.1 + 0.4 * Math.min(1, heightPx / 2000));
    jobs.begin(source);
    let missedPx = MISSED_PX;
    const level = ({ plant, skeleton }: (typeof ready)[number]) => plant.heightM * plant.pxPerM < missedPx * MARK_PX / MISSED_PX ? undefined : levelFor(skeleton, missedPx / (plant.size * plant.pxPerM));
    const all = () => ready.reduce((sum, one) => sum + (level(one)?.radiiM.length ?? 0), 0);
    let count = all();
    if (count > LINES) {
      const steps = ready.flatMap(({ plant, skeleton }) => [plant.heightM * plant.pxPerM * MISSED_PX / MARK_PX, ...skeleton.levels.map(l => l.errorM * plant.size * plant.pxPerM)])
        .filter(px => px >= MISSED_PX).sort((a, b) => a - b);
      let low = 0, high = steps.length - 1;
      while (low < high) { const mid = low + high >> 1; missedPx = steps[mid]! * PAST; if (all() > LINES) low = mid + 1; else high = mid; }
      missedPx = steps[low]! * PAST;
      count = all();
    }
    this.drawn = 0; this.lines = count;
    for (const one of ready) {
      const lines = level(one);
      out.by = one.plant.by ?? '';
      if (lines) { this.one(out, one.plant, one.skeleton, lines, missedPx); this.drawn++; } else later.push(one.plant);
    }
    out.by = '';
    for (const [name, skeleton] of held) {
      if (this.weight <= HELD) break;
      held.delete(name);
      this.weight -= weightOf(skeleton);
    }
    return later;
  }

  private nameOf({ kind, from }: Plant) {
    let name = this.names.get(from);
    if (!name) this.names.set(from, name = growKey(this.source, growAsk(kind, from)));
    return name;
  }

  private one(out: FlatScene, { size, turn, at, axes, offset, metres, frame, pxPerM }: Plant, { leaves, crownM }: Skeleton, { ends, radiiM }: Lines, missedPx: number) {
    const own = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][]).map(e => turnBy(turn, e)), basis = own.map(e => [0, 1, 2].map(i => (e[0]! * axes[0]![i]! + e[1]! * axes[1]![i]! + e[2]! * axes[2]![i]!) * size / metres));
    const foot = [0, 1, 2].map(i => offset[i]! + (at[0] * axes[0]![i]! + at[1] * axes[1]![i]! + at[2] * axes[2]![i]!) / metres);
    const [a, b, c] = basis as [number[], number[], number[]];
    const put = (x: number, y: number, z: number): Vec3 => [foot[0]! + x * a[0]! + y * b[0]! + z * c[0]!, foot[1]! + x * a[1]! + y * b[1]! + z * c[1]!, foot[2]! + x * a[2]! + y * b[2]! + z * c[2]!];
    for (let i = 0, k = 0; i < radiiM.length; i++, k += 6) {
      const wideM = radiiM[i]! * size;
      out.line(frame, put(ends[k]!, ends[k + 1]!, ends[k + 2]!), put(ends[k + 3]!, ends[k + 4]!, ends[k + 5]!), wideM >= WOOD[0].fromM ? WOOD[0].colour : wideM >= WOOD[1].fromM ? WOOD[1].colour : WOOD[2].colour);
    }
    if (!crownM) return;
    const [wideM, , topM] = crownM, crownPx = wideM * size * pxPerM;
    // As many shoots as leave some pixels between them.
    const shoots = Math.min(leaves.length / 3, Math.floor((crownPx / (2 * missedPx)) ** 2));
    for (let i = 0; i < 3 * shoots; i += 3) { const p = put(leaves[i]!, leaves[i + 1]!, leaves[i + 2]!); out.mark(frame, p[0], p[1], p[2], LEAF.colour, 2, 1); }
    const z = (crownM[1] + topM) / 2;
    if (crownPx > MARK_PX) RING.forEach(([x, y], i) => { const [u, v] = RING[(i + 1) % RING.length]!; out.line(frame, put(x * wideM, y * wideM, z), put(u * wideM, v * wideM, z), CROWN.colour); });
  }
}
const weightOf = ({ levels, leaves }: Skeleton) => levels.reduce((sum, { ends, radiiM }) => sum + ends.length + radiiM.length, leaves.length);
/** The coarsest that is off by less, m; the finest if none is. */
const levelFor = ({ levels }: Skeleton, offM: number): Lines => levels.find(({ errorM }) => errorM < offM) ?? levels.at(-1)!;
