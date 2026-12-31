import type { Moment } from '../../../universe/time/clock';
import type { ItemIndex } from '../../run/things/items';
import { jobKey, type Jobs, type JobSource } from '../../run/jobs/queue';
import type { AnyKind } from '../../run/things/kind';
import { sorted, type Bodies } from './geometry/bodies';
import { inFrame } from '../../../core/physics/frames/stand';
import { placedShapes } from './placed-shape';
import type { Put } from './space';
import { len, mul, sub, type Vector3 } from './geometry/vec';

const sources = new WeakMap<AnyKind, JobSource>();
const sourceOf = (k: AnyKind): JobSource => {
  const had = sources.get(k); if (had) return had;
  const s = k.solid!,
    made: JobSource = {
      id: `${k.id} solid`,
      ...import.meta.env.DEV && { revision: (k as JobSource).revision },
      jobs: { solid: { estimateMs: s.estimateMs, remember: true, ...s.keep && { keep: `${s.keep}|solid-1` }, ...s.scene && { alone: s.scene }, run: (q: object) => sorted(s.faces(q)),
        ...s.opening && { *steps(q: object): Generator<undefined, Bodies> { yield* s.opening!(q); return sorted(s.faces(q)); } } } } };
  sources.set(k, made); return made;
};
export const solidsOf = (kinds: readonly AnyKind[]): JobSource[] => kinds.filter(k => k.solid).map(sourceOf);

const REACH_M = 28, AGAIN_M = 8;

export class Near {
  private readonly made = new Map<string, Bodies>();
  private had: readonly Put[] = []; private from: Vector3 | null = null; private of = ''; private version = -1; private waits = 0; private asked: JobSource[] = [];
  constructor(private readonly index: ItemIndex, private readonly jobs: () => Jobs) {}

  get waiting(): number { return this.waits; }
  about(frame: string, eye: Vector3, metres: number, _time: Moment): readonly Put[] {
    const still = this.from && this.of === frame && this.version === this.index.version && len(sub(eye, this.from)) < AGAIN_M;
    if (still && (!this.waits || !this.came())) return this.had;
    this.from = [...eye]; this.of = frame; this.version = this.index.version; this.waits = 0;
    const out: Put[] = [], asked = new Set<JobSource>(), used = new Set<string>();
    for (const e of this.index.all()) {
      const { solid } = e.kind, { item } = e; if (!solid || item.place.frame !== frame || item.place.way) continue;
      const o = item.place.offset, away = Math.hypot(o[0] * metres - eye[0], o[1] * metres - eye[1], o[2] * metres - eye[2]) - e.reachM; if (away > REACH_M) continue;
      const of = solid.of ? solid.of(item.data) : item.data; if (!of) continue;
      const source = sourceOf(e.kind); this.take(source);
      const key = jobKey(source, 'solid', of), bodies = this.made.get(key); used.add(key);
      if (!bodies) { this.jobs().ask(source, 'solid', of, 100 / (1 + Math.max(away, 0))); asked.add(source); if (!this.jobs().hopeless(key)) this.waits++; continue; }
      const axes: [Vector3, Vector3, Vector3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const basis = axes.map(axis => inFrame(item.place.turn, axis)) as typeof axes;
      const pieces = solid.at ? (item.pieces ?? []).flatMap((piece, n) => {
        const part = solid.at!(piece, item.data);
        return part ? [{ name: `${e.key}#${n}`, rows: part.rows, part: part.part ?? 0 }] : [];
      }) : [{ name: `${e.key}#0`, part: 0 }];
      for (const put of placedShapes({ name: e.key, what: e.kind.id, stuff: solid.stuff?.(item.data), atM: mul(o, metres),
        size: item.size ?? 1, basis, pieces, mesh: bodies }, bodies))
        if (len(sub(put.at, eye)) - put.r < REACH_M) out.push(put);
    }
    for (const k of [...this.made.keys()]) if (!used.has(k)) this.made.delete(k);
    if (asked.size) this.jobs().begin(...asked);
    this.asked = [...asked];
    return this.had = out;
  }
  private came(): boolean { const n = this.made.size; for (const s of this.asked) this.take(s); return this.made.size !== n; }
  private take(s: JobSource): void { for (const { key, made } of this.jobs().take<Bodies>(s, Infinity)) this.made.set(key, made); }
}
