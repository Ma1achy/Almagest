import { describe, expect, it } from 'vitest';
import { SCENES } from '../../../../../src/kinds/shared/registry/scenes';
import { newFields } from '../../../../../src/engine/run/fields/stubs';
import { cellKey, type AnyKind, type Cell, type PlaceContext, type SettingsSpec } from '../../../../../src/engine/run/things/kind';
import { cellLevel } from '../../../../../src/engine/run/things/place';
import { randF32 } from '../../../../../src/core/random/rng';

const plain = (x: unknown) => JSON.stringify(x, (_, v) => typeof v === 'bigint' ? String(v) : v);
const LONG = 3000;
export const isSlow = (k: AnyKind) => Object.values(k.jobs ?? {}).some(j => j.estimateMs > LONG);
const ONLY_HEAVY: readonly string[] = ['rock-place', 'sea-isle', 'fungi', 'rock-roof'];
export function freeTests(kinds: readonly AnyKind[], slow: boolean): void {
describe.each(kinds.map(k => [k.id, k] as const))('%s', (id, k) => {
  const mine = (job: string) => k.jobs![job]!.estimateMs > LONG === slow;
  const scenes = (SCENES[id] ?? []).filter(s => !s.heavy), items = scenes.flatMap(s => s.items);
  if (!slow) it('has scenes', () => { if (ONLY_HEAVY.includes(id)) expect((SCENES[id] ?? []).length).toBeGreaterThan(0); else expect(items.length).toBeGreaterThan(0); });

  if (!slow) it('gets better level by level', () => {
    // source: run/things/kind.ts `stands`, a form that stands in until a level is made is of another row than the levels that stay
    for (const { data } of items) for (const row of [k.levels.filter(l => l.stands), k.levels.filter(l => !l.stands)]) row.forEach((l, i) => {
      const e = l.error(data); expect(e.lengthM).toBeGreaterThan(0); expect(e.light).toBeGreaterThanOrEqual(0); expect(Number.isFinite(l.bytes(data))).toBe(true);
      if (!i) return;
      // source: built/models/world.ts `saves`, a cut that keeps more than 0.7 of the whole piece is not worth its work and tells the error of the one before, so that none asks for it
      const before = row[i - 1]!.error(data).lengthM, spared = e.lengthM === before && l.bytes(data) >= 0.7 * row.at(-1)!.bytes(data);
      if (!spared) expect(e.lengthM).toBeLessThan(before);
    });
  });

  if (!slow) it('has groups that hold all their pieces', () => {
    const seen = new Set<unknown>();
    for (const item of items) if (item.groups && !seen.has(item.groups)) {
      seen.add(item.groups);
      expect(item.groups.reduce((a, g) => a + g.count, 0)).toBe(item.pieces!.length);
    }
  });

  it('gives the same work back from its jobs', () => {
    for (const [name, job] of Object.entries(k.jobs ?? {}).filter(([n]) => mine(n))) {
      const asks = new Map(items.slice(0, 2).map(({ data }) => { const of = job.of?.(data) ?? data; return [plain(of), of] as const; }));
      for (const of of asks.values()) {
        const a = job.run(structuredClone(of)), b = job.run(of);
        expect(a.words.length === b.words.length && a.words.every((x, i) => x === b.words[i]) && a.index.every((x, i) => x === b.index[i]), name).toBe(true);
        const drawn = a.index.length || a.corners || 0; expect(drawn % 3).toBe(0); expect(drawn).toBeGreaterThan(0);
      }
    }
  });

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
