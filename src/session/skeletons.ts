import { BoundedMap } from '../core/memory/cache';
import { turnBy } from '../core/physics/frames/stand';
import type { FlatScene } from '../engine/render/debug-picture/scene';
import type { Jobs } from '../engine/run/jobs/queue';
import type { AnyKind } from '../engine/run/things/kind';
import type { Quat } from '../core/physics/matter/types';
import { growAsk, growing, growKey, type Grown } from '../engine/run/things/skeleton';
import { shownAt, type Lines, type Skeleton } from '../makers/shared/skeleton/index';
import type { Vec3 } from '../core/physics/frames/coordinates';

export interface Plant { by?: string; kind: AnyKind; from: object; size: number; turn: Quat; at: Vec3; heightM: number;   pxPerM: number; frame: number; offset: Readonly<Vec3>; axes: readonly Readonly<Vec3>[]; metres: number }

interface Held { key: string; skeleton: Skeleton; fineM: number; steps: Grown['steps'] }
interface Wanted { plant: Plant; heightPx: number; pxPerM: number; fineM: number }

export const MARK_PX = 24, MISSED_PX = 3;
const LINES = 24_000, PAST = 1 + 1e-9, ASKED = 24, HELD = 6_000_000, FINER = 4;
export const WOOD = [{ fromM: .15, label: 'Wood over 30 cm', colour: 0xff2f5fa8 }, { fromM: .025, label: '5 to 30 cm', colour: 0xff5b93d8 }, { fromM: 0, label: 'Under 5 cm', colour: 0xffa9cdf0 }] as const;
export const LEAF = { label: 'Shoots', colour: 0xff62c46a }, CROWN = { label: 'Reach of the crown', colour: 0xff8a8a8a };
const RING = Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)] as const);

export class Skeletons {
  private readonly source;
  private readonly held = new Map<string, Held>();
  private readonly names = new WeakMap<object, string>();
  private readonly weights = new BoundedMap<string, number>(20_000);
  private weight = 0;
    drawn = 0; lines = 0; missing = 0;
  constructor(kinds: readonly AnyKind[], private readonly jobs: Jobs, private readonly room = HELD) { this.source = growing(kinds); }

  draw(out: FlatScene, plants: readonly Plant[]): Plant[] {
    const { jobs, source, held } = this;
    for (const { key, made: { ask, skeleton, steps } } of jobs.take<Grown>(source, Infinity)) {
      const name = nameOf(ask.kind, ask.from), before = held.get(name);
      if (!before || ask.fineM < before.fineM) this.hold(name, { key, skeleton, steps, fineM: ask.fineM });
    }
    const wanted = new Map<string, Wanted>(), later: Plant[] = [], ready: { plant: Plant; one: Held }[] = [];
    for (const plant of plants) {
      const name = this.nameOf(plant), one = held.get(name), heightPx = plant.heightM * plant.pxPerM, pxPerM = plant.size * plant.pxPerM, had = wanted.get(name);
      if (one) ready.push({ plant, one }); else later.push(plant);
      if (!had) wanted.set(name, { plant, heightPx, pxPerM, fineM: 0 });
      else { had.heightPx = Math.max(had.heightPx, heightPx); had.pxPerM = Math.max(had.pxPerM, pxPerM); }
    }
    const { missedPx, lines } = leastMissedPx(ready);
    for (const one of wanted.values()) one.fineM = fineFor(missedPx / one.pxPerM);
    const roomy = this.roomFor(wanted);
    this.letGo(wanted, roomy);
    const waiting = [...wanted].flatMap(([name, { plant, heightPx, fineM }]) => {
      const ask = growAsk(plant.kind, plant.from, fineM);
      return !roomy.has(name) || (held.get(name)?.fineM ?? Infinity) <= fineM || jobs.hopeless(growKey(source, ask)) ? [] : [{ ask, heightPx }];
    });
    this.missing = waiting.length;
    for (const { ask, heightPx } of waiting.sort((a, b) => b.heightPx - a.heightPx).slice(0, ASKED)) jobs.ask(source, 'skeleton', ask, 0.1 + 0.4 * Math.min(1, heightPx / 2000));
    jobs.begin(source);
    this.drawn = 0; this.lines = lines;
    for (const { plant, one: { skeleton } } of ready) {
      out.by = plant.by ?? '';
      if (isMark(plant, missedPx)) { later.push(plant); continue; }
      this.one(out, plant, skeleton, levelFor(skeleton.levels, missedPx / (plant.size * plant.pxPerM)), missedPx);
      this.drawn++;
    }
    out.by = '';
    return later;
  }

  private hold(name: string, one: Held | null) {
    const had = this.held.get(name);
    if (had) { this.weight -= weightOf(had.skeleton); this.held.delete(name); if (had.key !== one?.key) this.jobs.memory?.pin(had.key, false); }
    if (!one) return;
    const weight = weightOf(one.skeleton);
    this.held.set(name, one); this.weight += weight;
    this.weights.set(name + one.fineM, weight);
  }

  private roomFor(wanted: ReadonlyMap<string, Wanted>): ReadonlySet<string> {
    const roomy = new Set<string>();
    let weight = 0;
    for (const [name, { fineM }] of [...wanted].sort(([, a], [, b]) => b.heightPx - a.heightPx)) {
      weight += this.weights.get(name + fineM) ?? 0;
      if (weight > this.room && roomy.size) break;
      roomy.add(name);
    }
    return roomy;
  }

  private letGo(wanted: ReadonlyMap<string, Wanted>, roomy: ReadonlySet<string>) {
    const { memory } = this.jobs;
    for (const [name, { key }] of [...this.held]) {
      const shown = wanted.has(name);
      memory?.pin(key, shown);
      if (!shown && !memory?.has(key)) this.hold(name, null);
    }
    if (this.weight <= this.room) return;
    for (const [name, { key, skeleton, fineM, steps }] of [...this.held]) {
      const now = wanted.get(name)?.fineM;
      if (now === undefined) continue;
      if (!roomy.has(name)) this.hold(name, null);
      else if (fineM < now) this.hold(name, { key, skeleton: shownAt(skeleton, now), steps, fineM: now });
    }
  }

  private nameOf({ kind, from }: Plant) {
    let name = this.names.get(from);
    if (!name) this.names.set(from, name = nameOf(kind.with ?? kind.id, from));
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
    const shoots = Math.min(leaves.length / 3, Math.floor((crownPx / (2 * missedPx)) ** 2));
    for (let i = 0; i < 3 * shoots; i += 3) { const p = put(leaves[i]!, leaves[i + 1]!, leaves[i + 2]!); out.mark(frame, p[0], p[1], p[2], LEAF.colour, 2, 1); }
    const z = (crownM[1] + topM) / 2;
    if (crownPx > MARK_PX) RING.forEach(([x, y], i) => { const [u, v] = RING[(i + 1) % RING.length]!; out.line(frame, put(x * wideM, y * wideM, z), put(u * wideM, v * wideM, z), CROWN.colour); });
  }
}
const nameOf = (kind: string, from: object) => kind + JSON.stringify(from);
const fineFor = (offM: number) => FINER ** Math.floor(Math.log(offM) / Math.log(FINER));
const weightOf = ({ levels, leaves }: Skeleton) => levels.reduce((sum, { ends, radiiM }) => sum + ends.length + radiiM.length, leaves.length);
const levelFor = <L extends { errorM: number }>(levels: readonly L[], offM: number): L => levels.find(({ errorM }) => errorM < offM) ?? levels.at(-1)!;
const isMark = ({ heightM, pxPerM }: Plant, missedPx: number) => heightM * pxPerM < missedPx * MARK_PX / MISSED_PX;

function leastMissedPx(ready: readonly { plant: Plant; one: Held }[]) {
  let missedPx = MISSED_PX;
  const all = () => ready.reduce((sum, { plant, one }) => sum + (isMark(plant, missedPx) ? 0 : levelFor(one.steps, missedPx / (plant.size * plant.pxPerM)).lines), 0);
  let lines = all();
  if (lines <= LINES) return { missedPx, lines };
  const errors = ready.flatMap(({ plant, one }) => [plant.heightM * plant.pxPerM * MISSED_PX / MARK_PX, ...one.steps.map(l => l.errorM * plant.size * plant.pxPerM)])
    .filter(px => px >= MISSED_PX).sort((a, b) => a - b);
  let low = 0, high = errors.length - 1;
  while (low < high) { const mid = low + high >> 1; missedPx = errors[mid]! * PAST; if (all() > LINES) low = mid + 1; else high = mid; }
  missedPx = errors[low]! * PAST;
  lines = all();
  return { missedPx, lines };
}
