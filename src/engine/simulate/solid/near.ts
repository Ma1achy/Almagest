import type { Moment } from '../../../universe/time/clock';
import type { ItemIndex } from '../../run/things/items';
import { jobKey, type Jobs, type JobSource } from '../../run/jobs/queue';
import type { AnyKind } from '../../run/things/kind';
import { placeAt } from '../../../makers/built/ways/way';
import { sorted, type Bodies } from './geometry/bodies';
import type { Rows } from '../../run/things/solid';
import type { Put } from './space';
import { len, sub, type Turn, type Vector3 } from './geometry/vec';

const sources = new WeakMap<AnyKind, JobSource>();
const sourceOf = (k: AnyKind): JobSource => {
  const had = sources.get(k); if (had) return had;
  const s = k.solid!,
    made: JobSource = {
      id: `${k.id} solid`,
      ...import.meta.env.DEV && { revision: (k as JobSource).revision },
      jobs: { solid: { estimateMs: s.estimateMs, ...s.keep && { keep: `${s.keep}|solid-1` }, run: (q: object) => sorted(s.faces(q)) } } };
  sources.set(k, made); return made;
};
export const solidsOf = (kinds: readonly AnyKind[]): JobSource[] => kinds.filter(k => k.solid).map(sourceOf);

const REACH_M = 28, AGAIN_M = 8, KEPT = 48;
const UNIT: Rows = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export class Near {
  private readonly made = new Map<string, Bodies>(); private readonly reach = new WeakMap<Bodies, number[]>();
  private had: readonly Put[] = []; private from: Vector3 | null = null; private of = ''; private version = -1; private waits = 0; private asked: JobSource[] = [];
  constructor(private readonly index: ItemIndex, private readonly jobs: () => Jobs) {}

  get waiting(): number { return this.waits; }
  about(frame: string, eye: Vector3, metres: number, time: Moment): readonly Put[] {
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
      this.made.delete(key); this.made.set(key, bodies);
      const { own } = placeAt(item.place, time, metres), size = item.size ?? 1, list: readonly unknown[] = solid.at ? item.pieces ?? [] : [null];
      list.forEach((p, n) => {
        const put = solid.at ? solid.at(p, item.data) : { rows: UNIT, part: 0 }; if (!put) return;
        const m = put.rows,
          part = put.part ?? 0,
          on = (k: number) => [0, 1, 2].map(c => size * (m[k]! * own[0][c]! + m[4 + k]! * own[1][c]! + m[8 + k]! * own[2][c]!)) as Vector3,
          rows: Turn = [on(0), on(1), on(2)],
          t = on(3);
        const at: Vector3 = [o[0] * metres + t[0], o[1] * metres + t[1], o[2] * metres + t[2]], r = this.reachOf(bodies, part) * stretch(rows);
        if (r > 0 && len(sub(at, eye)) - r < REACH_M) out.push({ name: `${e.key}#${n}`, what: e.kind.id, stuff: solid.stuff?.(item.data), at, r, rows, bodies, part });
      });
    }
    for (const k of [...this.made.keys()]) { if (this.made.size <= KEPT) break; if (!used.has(k)) this.made.delete(k); }
    if (asked.size) this.jobs().begin(...asked);
    this.asked = [...asked];
    return this.had = out;
  }
  private came(): boolean { const n = this.made.size; for (const s of this.asked) this.take(s); return this.made.size !== n; }
  private take(s: JobSource): void { for (const { key, made } of this.jobs().take<Bodies>(s, Infinity)) this.made.set(key, made); }
  private reachOf(b: Bodies, part: number): number {
    let all = this.reach.get(b); if (!all) this.reach.set(b, all = []);
    if (all[part] === undefined) {
      let r = 0; const f = b.parts!;
      for (let i = f[part]!; i < f[part + 1]!; i++) { const o = 3 * b.f[i]!; r = Math.max(r, Math.hypot(b.p[o]!, b.p[o + 1]!, b.p[o + 2]!)); }
      if (b.cones) for (let o = 0; o < b.cones.length; o += 8) r = Math.max(
        r,
        Math.hypot(b.cones[o]!, b.cones[o + 1]!, b.cones[o + 2]!) + b.cones[o + 6]!,
        Math.hypot(b.cones[o + 3]!, b.cones[o + 4]!, b.cones[o + 5]!) + b.cones[o + 7]!
      );
      all[part] = r;
    }
    return all[part]!;
  }
}
function stretch(m: Turn): number {
  const d = (x: Vector3, y: Vector3) => Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2]), a = d(m[0], m[1]), b = d(m[1], m[2]), c = d(m[2], m[0]);
  return Math.sqrt(Math.max(d(m[0], m[0]) + a + c, d(m[1], m[1]) + a + b, d(m[2], m[2]) + b + c));
}
