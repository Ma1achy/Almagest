/** Tests every kind gets for nothing, from its record and its scenes (docs/adding-a-kind.md). The shader is run by the wgsl_reflect interpreter. */
import { afterEach, describe, expect, it } from 'vitest';
import { SCENES } from '../../../src/kinds/scenes';
import { kindCode, layoutsOf, rowValues } from '../../../src/engine/compose';
import { FAMILIES } from '../../../src/engine/matter/families/index';
import type { MaterialRow } from '../../../src/engine/matter/types';
import { newFields } from '../../../src/engine/fields/stubs';
import { cellKey, type Cell, type Item, type PlaceContext, type SettingsSpec } from '../../../src/engine/kind';
import { cellLevel } from '../../../src/engine/place';
import { randF32 } from '../../../src/core/rng';
import type { AnyKind } from '../../../src/engine/kind';
import { posed } from '../engine/pose';

const BANDS = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, plain = (x: unknown) => JSON.stringify(x, (_, v) => typeof v === 'bigint' ? String(v) : v);

/** A level or a job that takes longer than this, ms, by its own word, is tried in the suite only (tests/unit/suite/kinds-slow.test.ts). */
const LONG = 3000;
const jobsOf = (l: AnyKind['levels'][number]) => [l, ...l.more ?? []].flatMap(m => m.needs?.job ? [m.needs.job] : []);
export const isSlow = (k: AnyKind) => Object.values(k.jobs ?? {}).some(j => j.estimateMs > LONG);
/** Kinds whose smallest scene takes minutes to make: these tests see nothing of them. alien-places.test.ts holds the islands; fungi.test.ts holds the fungi, niches.test.ts the cave's roof; sea-swim.test.ts the animals of the alien seas; nothing holds the dark world's places yet. */
const ONLY_HEAVY: readonly string[] = ['rock-place', 'sea-isle', 'fungi', 'rock-roof', 'sea-swims'];
export function freeTests(kinds: readonly AnyKind[], slow: boolean): void {
// All of this runs without a pause, a minute and more on a busy machine: let the runner hear from it between two tests, or it gives up.
afterEach(() => new Promise<void>(r => { setTimeout(r); }));
describe.each(kinds.map(k => [k.id, k] as const))('%s', (id, k) => {
  const mine = (job: string) => k.jobs![job]!.estimateMs > LONG === slow, tried = k.levels.map((l, i) => ({ l, i })).filter(({ l }) => slow ? jobsOf(l).some(mine) : jobsOf(l).every(mine));
  /** The meshes that have a part in a level, each with a few of its pieces. */
  const meshes = (item: Item<any, any>, level: number): [number, Item<any, any>][] => {
    if (!item.groups) return [[0, item]];
    const by = new Map<number, unknown[]>(); let first = 0;
    for (const g of item.groups) { by.set(g.mesh ?? 0, [...by.get(g.mesh ?? 0) ?? [], ...item.pieces!.slice(first, first + g.count)]); first += g.count; }
    return [...by].filter(([m]) => { const use = m ? k.levels[level]!.more![m - 1]! : k.levels[level]!; return use.corners || use.needs?.job; }).map(([m, pieces]) => [m, { ...item, pieces, groups: undefined }]);
  };
  const scenes = (SCENES[id] ?? []).filter(s => !s.heavy), items = scenes.flatMap(s => s.items);
  if (!slow) it('has scenes', () => { if (ONLY_HEAVY.includes(id)) expect((SCENES[id] ?? []).length).toBeGreaterThan(0); else expect(items.length).toBeGreaterThan(0); });

  if (!slow) it('writes a whole row, the same twice', () => {
    const { row } = layoutsOf(k);
    for (const { data } of items.slice(0, 20)) {
      const make = () => { const w = new Uint32Array(row.words); row.write(rowValues(k, data, 5n << 32n, BANDS), w, 0, () => 1); return w; }, a = make();
      expect([...make()]).toEqual([...a]);
      const bad = row.fields.filter(f => { const v = row.read(a, 0)[f.name]!; return !(Array.isArray(v) ? v : [v]).every(Number.isFinite); });
      expect(bad.map(f => f.name)).toEqual([]);
    }
  });

  if (!slow) it('names every family of matter that its materials belong to, and has no other in its shader', () => {
    const { row, piece } = layoutsOf(k), met = new Set<string>(), look = (m: MaterialRow) => { met.add(FAMILIES[m.family]!.id); return 0; };
    for (const item of items) { row.write(rowValues(k, item.data, 0n, BANDS), new Uint32Array(row.words), 0, look); for (const p of (item.pieces ?? []).slice(0, 200)) piece.write(k.piece!.values(p), new Uint32Array(piece.words), 0, look); }
    met.delete('plain'); expect([...met].filter(f => !k.matter?.includes(f))).toEqual([]); expect((k.matter ?? []).filter(f => !FAMILIES.some(x => x.id === f))).toEqual([]);
    const code = kindCode(k), text = (f: string) => code.includes(`fn mat_${f}(`); for (const f of FAMILIES) expect(text(f.id), f.id).toBe(f.id === 'plain' || !!k.matter?.includes(f.id));
  });

  if (!slow) it('gets better level by level', () => {
    for (const { data } of items) k.levels.forEach((l, i) => {
      const e = l.error(data); expect(e.lengthM).toBeGreaterThan(0); expect(e.light).toBeGreaterThanOrEqual(0); expect(Number.isFinite(l.bytes(data))).toBe(true);
      if (i) expect(e.lengthM).toBeLessThan(k.levels[i - 1]!.error(data).lengthM);
    });
  });

  it('draws at every level, inside its bounds, with corners that are numbers', () => {
    const had = new Set<string>();
    for (const item of items) {
      const key = plain(item.data); if (had.has(key) || had.size > (slow ? 1 : 4)) continue; had.add(key);
      const reach = k.reachM(item) * 1.00001;
      tried.forEach(({ i: level }) => {
        let far = 0, bad = 0, short = 0, parts = 0;
        for (const c of meshes(item, level).flatMap(([mesh, own]) => posed(k, own, level, undefined, undefined, mesh)).flat()) { const r = Math.hypot(...c.p); if (!Number.isFinite(r + c.n[0] + c.uv[0] + c.edge)) bad++; far = Math.max(far, r); if (Math.abs(Math.hypot(...c.n) - 1) > .01) short++; parts = Math.max(parts, c.part); }
        expect({ level, bad, short }).toEqual({ level, bad: 0, short: 0 }); expect(far).toBeLessThanOrEqual(reach); expect(far).toBeGreaterThan(0); expect(parts).toBeLessThan(65536);
      });
    }
  }, 300_000);

  it('has groups that hold all their pieces', () => {
    // Things of one form share one list: it is looked at once, at a dozen of its groups.
    const seen = new Set<unknown>();
    for (const item of items) if (item.groups && !seen.has(item.groups)) {
      seen.add(item.groups); const step = Math.ceil(item.groups.length / 12);
      expect(item.groups.reduce((a, g) => a + g.count, 0)).toBe(item.pieces!.length); let first = 0;
      for (const [i, g] of item.groups.entries()) { const part = { ...item, pieces: item.pieces!.slice(first, first + g.count), groups: undefined }; first += g.count; if (i % step) continue; const l = tried.find(({ l }) => !l.whole)?.i; if (l === undefined) continue; const m = g.mesh ?? 0, use = m ? k.levels[l]!.more![m - 1]! : k.levels[l]!; if (use.corners || use.needs?.job) for (const c of posed(k, part, l, 999, 300, m).flat()) expect(Math.hypot(...c.p.map((x, i) => x - g.at[i]! * (item.size ?? 1)))).toBeLessThanOrEqual(g.reachM * (item.size ?? 1) * 1.0001); }
    }
  });

  it('gives the same work back from its jobs', () => {
    for (const [name, job] of Object.entries(k.jobs ?? {}).filter(([n]) => mine(n))) {
      // Things that ask for the same work are one: the first two patches of ground ask for the same stones, a minute's work each time.
      const asks = new Map(items.slice(0, 2).map(({ data }) => { const of = job.of?.(data) ?? data; return [plain(of), of] as const; }));
      for (const of of asks.values()) {
        const a = job.run(structuredClone(of)), b = job.run(of);
        expect(a.words.length === b.words.length && a.words.every((x, i) => x === b.words[i]) && a.index.every((x, i) => x === b.index[i]), name).toBe(true);
        const drawn = a.index.length || a.corners || 0; expect(drawn % 3).toBe(0); expect(drawn).toBeGreaterThan(0);
      }
    }
  }, 300_000);

  if (k.place && !slow) it('places the same things in any order of cells', () => {
    const settings = Object.fromEntries(Object.entries((k.settings ?? {}) as SettingsSpec).map(([n, s]) => [n, s.default])), cells: Cell[] = k.place!.layers.flatMap((l: { cellM: number }, layer: number) => Array.from({ length: 6 }, (_, i): Cell => { const level = cellLevel(6e6, l.cellM), n = 2 ** level; return { frame: 'a/ground', level, at: [i, Math.floor(.3 * n) + i, Math.floor(.7 * n) - i], layer }; }));
    const all = (list: Cell[]) => new Map(list.map(c => {
      const ctx: PlaceContext<any> = { seed: 3, settings, body: { id: 'a', radiusM: 6e6, gravity: 9.8 }, fields: newFields().seal(), chance: (n, q) => randF32(c.at[0] * 7 + c.at[1], c.at[2], n, q), chanceIn: o => (n, q) => randF32(o.at[0] * 7 + o.at[1], o.at[2], n, q) };
      return [cellKey(c), plain([...k.place!.items(ctx, c)])];
    }));
    const a = all(cells), b = all([...cells].reverse()); for (const [c, x] of a) expect(b.get(c)).toBe(x);
  });
});
}
