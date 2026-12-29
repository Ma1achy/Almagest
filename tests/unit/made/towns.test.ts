/**
 * Towns beside their own program (cloud/settlements d2f53bc62, run on the same land on 25 December 2026): the old camera, and of every stuff as many triangles. A region takes minutes to grow and a view a minute to build:
 * TOWNS=all tries every one, TOWNS=name,name those. TOWN_NETS=1 writes what is kept of them, src/made/works/towns.json and src/made/towns/nets.bin.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SETTINGS } from '../../../src/made/old/settlements/land.ts';
import { Stage } from '../../../src/made/old/settlements/stage.ts';
import { VIEWS } from '../../../src/made/old/settlements/views.ts';
import { quiet } from '../../../src/made/works/family';
import { NETS, grown, towns } from '../../../src/made/works/towns';
import type { V3 } from '../../../src/craft/laid/scene';

type Shot = { eye: V3; to: [number, number]; fov: number };
const views = VIEWS as unknown as Record<string, { land: string; year: number; shot(t: unknown, s: unknown): Shot }>, ask = process.env.TOWNS, old: Record<string, { eye: V3; by: Record<string, number> }> = existsSync(new URL('./towns.json', import.meta.url)) ? JSON.parse(readFileSync(new URL('./towns.json', import.meta.url), 'utf8')) : {};
const at = (p: string) => new URL(`../../../src/made/${p}`, import.meta.url);
type Built = { mats: Map<string, number>; mesh: { nt: number; m: ArrayLike<number> }[] };
const count = (sc: Built) => { const names = new Map([...sc.mats].map(([k, i]) => [i, k])), by: Record<string, number> = {}; for (const m of sc.mesh) for (let i = 0; i < m.nt; i++) { const k = names.get(m.m[i]!)!; by[k] = (by[k] ?? 0) + 1; } return by; };

it.runIf(process.env.TOWN_NETS)('writes', () => {
  const said: Record<string, unknown> = {}, nets: Int16Array[] = [], n = NETS.cells;
  for (const name of towns.views) {
    const T = grown(name), S = new Stage(T, views[name]!.year), shot = views[name]!.shot(T, S), e = shot.eye, bed = S as unknown as { high(x: number, y: number, fp: number): number };
    NETS.half.forEach((half, k) => {
      const d = 2 * half / (n - 1), h = new Float64Array(n * n), o = new Int16Array(n * n), off = [0.6, 1.5, 6][k]!;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = bed.high(e[0] - half + i * d, e[1] - half + j * d, d);
      // The lowest of its neighbours, and a little under that: nowhere above the old maker's ground.
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let m = 1e9; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < n && y < n) m = Math.min(m, h[y * n + x]!); } o[j * n + i] = Math.max(-32000, Math.round(10 * (m - off))); }
      nets.push(o);
    });
    const view = quiet(() => S.build(shot as never)), dir = process.env.TOWN_NETS!; said[name] = { eye: e, to: shot.to, fov: shot.fov, view: Object.fromEntries(Object.entries(view).filter(([k]) => ['size', 'sun', 'haze', 'cloud', 'stops', 'night'].includes(k))) };
    if (dir !== '1') { mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/${name}.json`, JSON.stringify({ eye: e, by: count((S as unknown as { sc: Built }).sc) })); }
  }
  writeFileSync(at('works/towns.json'), `{\n${Object.entries(said).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  writeFileSync(at('towns/nets.bin'), new Uint8Array(Int16Array.from(nets.flatMap(a => [...a])).buffer));
}, 7_200_000);
it('says of each where the eye is, over the land the world has there', () => {
  for (const v of towns.views) { const r = towns.record(v), shape = (r.ground as unknown as { shape(x: number, y: number): number }).shape; expect(r.at[2] - shape(r.at[0], r.at[1]), v).toBeGreaterThan(1); expect(Math.abs(shape(r.at[0] + 9000, r.at[1])), v).toBeLessThan(3000); expect(SETTINGS[views[v]!.land], v).toBeDefined(); }
});
it.each(Object.keys(old).filter(v => ask === 'all' || ask?.split(',').includes(v)))('%s', v => {
  const { by, eye } = old[v]!, now = count(towns.things(v) as unknown as Built); towns.record(v).at.forEach((x, i) => expect(x).toBeCloseTo(eye[i]!, 6));
  expect(now).toEqual(by);
}, 1_800_000);
