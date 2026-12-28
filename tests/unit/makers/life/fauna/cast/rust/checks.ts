import { valueOf } from '../../../../../names/value';
import { expect, it } from 'vitest';
import { bodiesOf, grown } from '../../../../../../../src/makers/life/fauna/cast/index';
import { CASTS } from '../../../../../../../src/makers/life/fauna/cast/casts';
import old from './checks.reference.json';

// source: cloud/dinosaurs 9aba078c8
interface Then { kg: number; points: number; mats: number; mesh: number[][]; more: number; tri: number }
const FEATHERED = ['microraptor', 'quetzalcoatlus', 'ossar'], OLD: Record<string, Record<string, Then>> = old, level = (cast: string) => CASTS[cast]!.text.replace(/^place .*$/m, '');
const close = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${what}: ${a}, then ${b}`).toBeLessThanOrEqual(by);
export function castsHold<K extends keyof typeof old>(key: K, ...names: (keyof typeof old[K] & string)[]): void {
  const split = key.lastIndexOf(' '), file = key.slice(0, split), t = Number(key.slice(split + 1));
  const text = level(file), bodies = bodiesOf(text), all = Object.keys(OLD[key]!);
  if (!names.length || names.some(name => name === all[0])) it(`${key} s: names every body of the old program`, () => {
    expect(bodies.filter(l => l.kind === 'animal').map(l => l.name).sort()).toEqual([...all].sort());
  });
  it.each(names.length ? names : all)(`${key} s: %s as the old program grew it`, name => {
    const was = OLD[key]![name]!;
    const g = valueOf(grown({ file, name, text, t, pull: 9.81 }, { px: 1 })), tag = `${key} ${name}`; close(g.points, was.points, 4, tag); expect(Math.abs(g.mass / was.kg - 1), tag).toBeLessThan(2e-3);
    expect(g.scene.mesh.length, tag).toBe(was.more);
    const kind = bodies.find(l => l.name === name)!.opt.kind![0]!.split(':')[0]!; if (!FEATHERED.includes(kind)) close(g.scene.mesh.reduce((s, m) => s + m.nt, 0), was.tri, 8, tag);
    was.mesh.forEach((w, k) => {
      const M = g.scene.mesh[k]!, mean = (a: ArrayLike<number>, by = 1) => [0, 1, 2].map(c => { let v = 0; for (let j = 0; j < M.nv; j++) v += a[3 * j + c]!; return by * v / M.nv; }), size = Math.hypot(...[0, 1, 2].map(c => was.mesh[0]![14 + c]! - was.mesh[0]![11 + c]!)); close(M.nv, w[0]!, k ? 0 : 24, `${tag} mesh ${k}`); close(M.nt, w[1]!, k ? 0 : 8, `${tag} mesh ${k}`);
      [...mean(M.p.a).map(v => v / size), ...mean(M.q.a), ...mean(M.c.a, 128)].forEach((v, c) => expect(Math.abs(v - w[c + 2]! / (c < 3 ? size : 1)), `${tag} mesh ${k}, number ${c}`).toBeLessThan([1e-4, 2e-3, 0.5][Math.floor(c / 3)]!));
    });
  }, 900_000);
}
