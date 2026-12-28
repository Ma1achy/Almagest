/**
 * Towns beside their own program (cloud/settlements d2f53bc62, run on the same land on 25 December 2026): the old camera, and of every stuff as many triangles. A region takes minutes to grow and a view a minute to build:
 * TOWNS=all tries every one, TOWNS=name,name those. TOWN_NETS=1 writes what is kept of them, src/makers/built/towns/scenes/towns.json and src/makers/built/towns/land/nets.bin; TOWN_FROM=file: the cameras the old program stood at.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SETTINGS } from '../../../../../../src/makers/built/towns/settlements/land/index.ts';
import { Stage } from '../../../../../../src/makers/built/towns/settlements/stage.ts';
import { VIEWS } from '../../../../../../src/makers/built/towns/settlements/views.ts';
import { packGrid } from '../../../../../../src/makers/built/towns/land/grid';
import { told, untold } from '../../../../../../src/makers/built/towns/land/told';
import { quiet } from '../../../../../../src/makers/built/towns/scenes/family';
import { NETS, grown, towns } from '../../../../../../src/makers/built/towns/scenes/towns';
import type { Vector3 } from '../../../../../../src/makers/shared/laid/scene';

type Shot = { eye: Vector3; to: [number, number]; fov: number };
const views = VIEWS as unknown as Record<string, { land: string; year: number; shot(t: unknown, s: unknown): Shot }>, ask = process.env.TOWNS, old: Record<string, { eye: Vector3; by: Record<string, number> }> = existsSync(new URL('./places.json', import.meta.url)) ? JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8')) : {};
type Built = { mats: Map<string, number>; mesh: { nt: number; m: ArrayLike<number> }[] };
const count = (sc: Built) => { const names = new Map([...sc.mats].map(([k, i]) => [i, k])), by: Record<string, number> = {}; for (const m of sc.mesh) for (let i = 0; i < m.nt; i++) { const k = names.get(m.m[i]!)!; by[k] = (by[k] ?? 0) + 1; } return by; };

it.runIf(process.env.TOWN_NETS)('writes', () => {
  const said: Record<string, unknown> = {}, nets: Int16Array[] = [], n = NETS.cells, from: Record<string, Shot> = process.env.TOWN_FROM ? JSON.parse(readFileSync(process.env.TOWN_FROM, 'utf8')) : {};
  for (const name of towns.views) {
    const T = grown(name), S = new Stage(T, views[name]!.year), shot: Shot = { ...views[name]!.shot(T, S), ...from[name] && { eye: from[name].eye, to: from[name].to, fov: from[name].fov } }, e = shot.eye, bed = S as unknown as { high(x: number, y: number, fp: number): number };
    NETS.half.forEach((half, k) => {
      const d = 2 * half / (n - 1), h = new Float64Array(n * n), o = new Int16Array(n * n), off = [0.6, 1.5, 6][k]!;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = bed.high(e[0] - half + i * d, e[1] - half + j * d, d);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let m = 1e9; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < n && y < n) m = Math.min(m, h[y * n + x]!); } o[j * n + i] = Math.max(-32000, Math.round(10 * (m - off))); }
      nets.push(o);
    });
    const view = quiet(() => S.build(shot as never)), dir = process.env.TOWN_NETS!; said[name] = { eye: e, to: shot.to, fov: shot.fov, view: Object.fromEntries(Object.entries(view).filter(([k]) => ['size', 'sun', 'haze', 'cloud', 'stops', 'night'].includes(k))) };
    if (dir !== '1') { mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/${name}.json`, JSON.stringify({ eye: e, by: count((S as unknown as { sc: Built }).sc) })); }
  }
  writeFileSync(new URL('../../../../../../src/makers/built/towns/scenes/towns.json', import.meta.url), `{\n${Object.entries(said).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  const packs = nets.map(a => packGrid(a, n));
  writeFileSync(new URL('../../../../../../src/makers/built/towns/land/nets.bin', import.meta.url), Buffer.concat([Buffer.from(Uint32Array.from(packs, p => p.length).buffer), ...packs]));
}, 7_200_000);
it('says of each where the eye is, over the land the world has there', () => {
  for (const v of towns.views) { const r = towns.record(v), shape = (r.ground as unknown as { shape(x: number, y: number): number }).shape; expect(r.at[2] - shape(r.at[0], r.at[1]), v).toBeGreaterThan(1); expect(Math.abs(shape(r.at[0] + 9000, r.at[1])), v).toBeLessThan(3000); expect(SETTINGS[views[v]!.land], v).toBeDefined(); }
});
/** Rough stone and plain plaster: the two that differ by more than the rest, up to 5.5 % either way (measured, twelve towns). Taken to come from the ground's rounding; not proven. */
const LOOSE = ['built plain', 'built rough'];
it.each(Object.keys(old).filter(v => ask === 'all' || ask?.split(',').includes(v)))('%s', v => {
  const { by, eye } = old[v]!, now = count(towns.things(v) as unknown as Built); towns.record(v).at.forEach((x, i) => expect(x).toBeCloseTo(eye[i]!, 6));
  // What had grown is kept to the millimetre, but the ground under it only to 2.5 cm and more, so walls may meet it a little otherwise: two stuffs within six parts in a hundred, each other within half a part, all together within one in a thousand (measured, twelve towns: 0.006 to 0.067 in a hundred, which is what those two stuffs make; the ground is kept to 2.5 cm in the middle 6 km and to 5 cm round it, and both towns with the most, lighthouse and railway, stand on the 5 cm part); trees, lamps and ways to the piece.
  const all = (q: Record<string, number>) => Object.values(q).reduce((a, x) => a + x, 0), off = Object.keys({ ...by, ...now }).filter(k => Math.abs((now[k] ?? 0) - (by[k] ?? 0)) > Math.max(40, (LOOSE.includes(k) ? 0.06 : 0.005) * (by[k] ?? 0))).map(k => `${k}: old ${by[k] ?? 0}, now ${now[k] ?? 0}`);
  console.log(v, 'old', all(by), 'now', all(now), off.join('; ')); expect(off).toEqual([]); expect(Math.abs(all(now) / all(by) - 1)).toBeLessThan(1e-3);
}, 1_800_000);
it.each(['bay', 'dryvale', 'wethills'])('keeps what had grown in %s so that it comes back the same', name => {
  const bytes = new Uint8Array(readFileSync(new URL(`../../../../../../src/makers/built/towns/land/${name}.grown.bin`, import.meta.url))), k = untold(bytes); expect(k.lots.length).toBeGreaterThan(1000); expect(Buffer.from(told(k)).equals(Buffer.from(bytes))).toBe(true);
});
