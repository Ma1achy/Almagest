import { afterEach, describe, expect, it } from 'vitest';
import { SCENES } from '../../../src/kinds/scenes';
import { kindCode, layoutsOf, rowValues } from '../../../src/engine/compose';
import { FAMILIES } from '../../../src/engine/matter/families/index';
import type { MaterialRow } from '../../../src/core/matter-types';
import type { AnyKind, Item } from '../../../src/engine/kind';
import { posed } from './pose';

const BANDS = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, plain = (x: unknown) => JSON.stringify(x, (_, v) => typeof v === 'bigint' ? String(v) : v);
const LONG = 3000;
const jobsOf = (l: AnyKind['levels'][number]) => [l, ...l.more ?? []].flatMap(m => m.needs?.job ? [m.needs.job] : []);
export const isSlow = (k: AnyKind) => Object.values(k.jobs ?? {}).some(j => j.estimateMs > LONG);
export function oldFreeTests(kinds: readonly AnyKind[], slow: boolean): void {
afterEach(() => new Promise<void>(r => { setTimeout(r); }));
describe.each(kinds.map(k => [k.id, k] as const))('%s', (id, k) => {
  const mine = (job: string) => k.jobs![job]!.estimateMs > LONG === slow, tried = k.levels.map((l, i) => ({ l, i })).filter(({ l }) => slow ? jobsOf(l).some(mine) : jobsOf(l).every(mine));
  const meshes = (item: Item<any, any>, level: number): [number, Item<any, any>][] => {
    if (!item.groups) return [[0, item]];
    const by = new Map<number, unknown[]>(); let first = 0;
    for (const g of item.groups) { by.set(g.mesh ?? 0, [...by.get(g.mesh ?? 0) ?? [], ...item.pieces!.slice(first, first + g.count)]); first += g.count; }
    return [...by].filter(([m]) => { const use = m ? k.levels[level]!.more![m - 1]! : k.levels[level]!; return use.corners || use.needs?.job; }).map(([m, pieces]) => [m, { ...item, pieces, groups: undefined }]);
  };
  const scenes = (SCENES[id] ?? []).filter(s => !s.heavy), items = scenes.flatMap(s => s.items);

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

  it('has groups that hold all their pieces in pose', () => {
    const seen = new Set<unknown>();
    for (const item of items) if (item.groups && !seen.has(item.groups)) {
      seen.add(item.groups); const step = Math.ceil(item.groups.length / 12);
      let first = 0;
      for (const [i, g] of item.groups.entries()) { const part = { ...item, pieces: item.pieces!.slice(first, first + g.count), groups: undefined }; first += g.count; if (i % step) continue; const l = tried.find(({ l }) => !l.whole)?.i; if (l === undefined) continue; const m = g.mesh ?? 0, use = m ? k.levels[l]!.more![m - 1]! : k.levels[l]!; if (use.corners || use.needs?.job) for (const c of posed(k, part, l, 999, 300, m).flat()) expect(Math.hypot(...c.p.map((x, i) => x - g.at[i]! * (item.size ?? 1)))).toBeLessThanOrEqual(g.reachM * (item.size ?? 1) * 1.0001); }
    }
  });
});
}
