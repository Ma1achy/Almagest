import '../../../../../src/makers/life/alien/ossar/code';
import { expect, it } from 'vitest';
import { ossarHouses } from '../../../../../src/makers/life/alien/ossar/index';
import { CAST_PLACES, grown } from '../../../../../src/makers/life/flora/forest/elsewhere';
import { wood } from '../../../../../src/makers/life/flora/sites/causes/stand';
import { country } from '../../../../../src/makers/life/flora/sites/causes/land';
import old from './index.reference.json';

/** Written by the old program (cloud/dinosaurs, elsewhere/worlds.ts): each lot of the town; of each house raised for the picture of the yard its points, triangles and the sum of its corners; the ground and how worn it is at points. */
const near = (a: number, b: number, what: string, by = 1e-5) => expect(Math.abs(a - b), `${what}: ${a}, then ${b}`).toBeLessThan(by * (1 + Math.abs(b)));
it('is laid out as in the old program', () => {
  const l = grown(22).t.lots; expect(l.length).toBe(old.lots.length);
  l.forEach((q, i) => { const w = old.lots[i]!; expect(q.form).toBe(w[0]); [q.x, q.y, q.z, q.yaw, q.size, q.len, q.wide, q.high, q.year].forEach((v, k) => near(v, w[k + 1] as number, `lot ${i}, ${k}`)); });
}, 120_000);
it('has its houses, shape by shape', () => {
  const m = ossarHouses('ossar-town').mesh; expect(m.map(q => [q.nv, q.nt])).toEqual(old.meshes.map(q => q.slice(0, 2)));
  m.forEach((q, i) => { let s = 0; for (let k = 0; k < 3 * q.nv; k++) s += Math.abs(q.p.a[k]!); near(s, old.meshes[i]![2]!, `house ${i}`); });
}, 120_000);
it('lies on the same ground, laid level under its houses and worn along its ways', () => {
  const P = CAST_PLACES['ossar-town']!(), L = country(P.ground);
  old.ground.forEach((v, n) => near(L.high(-60 + 9 * (n % 12), -10 + 9 * Math.floor(n / 12), 0.05), v, `ground ${n}`, 1e-4)); old.path.forEach((v, n) => near(P.path!(-30 + 6 * (n % 10), 10 + 6 * Math.floor(n / 10)), v, `way ${n}`));
}, 120_000);
it('keeps its trees off its houses', () => { const P = CAST_PLACES['ossar-town']!(), [x, y] = P.eye; expect(wood(country(P.ground), P.wood!, x - 60, y - 60, x + 60, y + 60).stems.filter(P.keep!).length).toBe(116); }, 120_000);
