import type { CameraState } from '../../core/camera';
import { pick } from '../choose';
import type { Seen } from '../items';
import { largest, Places } from '../visible';
import { levelKey, within } from './draws';
import type { Draw } from './draw';
import { farOnes, MOST_POINTS, type Far } from './points';

export class Visible {
  readonly mist = new Places();
  readonly lamps = new Places();
  readonly beside = new Places();
  private readonly runs: Set<string>[] = [];
  limit(focalPx: number, cut: () => void) {
    let i = 0;
    return (list: readonly Draw[]) => within(list, cut, focalPx, this.runs[i++] ??= new Set());
  }

  private meshes = new Set<string>();
  private points = new Set<string>();
  private levels = new Set<string>();
  submitted = false;
  counts: Record<string, number> = {};
  dropped: Record<string, number> = {};

  reset(): void {
    this.submitted = false; this.counts = {}; this.dropped = {};
    this.lamps.dropped = this.mist.dropped = this.beside.dropped = 0;
  }

  get omitted() {
    return { ...this.dropped, lamps: this.lamps.dropped, mist: this.mist.dropped, casters: this.beside.dropped };
  }

  pick(all: Seen[], camera: CameraState, focalPx: number) {
    const picked = pick(all, camera, focalPx, undefined, this.meshes);
    this.meshes = new Set(picked.items.map(s => s.entry.key));
    const far = farOnes(all, camera, focalPx, MOST_POINTS, this.points, n => { this.dropped.points = n; });
    this.points = new Set(far.map(x => x.of.entry.key));
    return { picked, far };
  }

  fit(eye: Draw[], shadows: Draw[][], focalPx: number, most: number): void {
    const sizes = new Map<string, number>();
    for (const list of [eye, ...shadows]) for (const x of list) {
      const key = levelKey(x), s = x.seen;
      const radiusPx = s.entry.reachM * focalPx / s.originM;
      sizes.set(key, Math.max(radiusPx, sizes.get(key) ?? 0));
    }
    if (sizes.size <= most) { this.levels = new Set(sizes.keys()); return; }
    this.dropped.meshes = sizes.size - most;
    const candidates = [...sizes].map(([key, radiusPx]) => ({ key, radiusPx }));
    this.levels = new Set(largest(candidates, most, this.levels).map(x => x.key));
    for (const list of [eye, ...shadows]) {
      let n = 0;
      for (const x of list) if (this.levels.has(levelKey(x))) list[n++] = x;
      list.length = n;
    }
  }

  record(eye: Draw[], points: readonly Far[], loose: number): void {
    const seen = new Set<Seen>();
    const add = (s: Seen) => {
      if (seen.has(s)) return;
      seen.add(s);
      const id = s.entry.kind.id;
      this.counts[id] = (this.counts[id] ?? 0) + 1;
    };
    for (const x of eye) add(x.seen);
    for (const x of points) add(x.of);
    if (loose) this.counts.loose = loose;
  }
}

export function packLevels(draws: readonly Draw[], shadows: readonly Draw[][], offsets: Map<string, number>, bytes: number) {
  offsets.clear();
  const rows: Draw[] = [];
  for (const list of [draws, ...shadows]) for (const x of list) {
    const key = levelKey(x);
    if (offsets.has(key)) continue;
    offsets.set(key, rows.length * bytes);
    rows.push(x);
  }
  const levels = new Uint32Array(Math.max(1, rows.length) * bytes / 4);
  const told = new Uint32Array(4 * Math.ceil(rows.length / 2));
  rows.forEach((x, i) => {
    levels.set([x.level, x.made?.wordsAt ?? 0, x.mesh, i], i * bytes / 4);
    told.set([x.level | x.mesh << 8, x.made?.wordsAt ?? 0], 2 * i);
  });
  return { levels, told };
}
