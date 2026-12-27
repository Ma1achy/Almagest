import { expect, it } from 'vitest';
import { bodiesOf, grown } from '../../../../../../src/makers/fauna/cast/index';
import { CASTS } from '../../../../../../src/makers/fauna/cast/casts';
import old from './checks.reference.json';

/** Written by the old program (cloud/dinosaurs 9aba078c8, `dinosaurs CAST OUT coarse=100000 t=…`, on level ground): mass, points of the grown net, and of the first four meshes (skin, eyes, horn) points, triangles, middles of places, slopes and colours, and their room. */
interface Then { kg: number; points: number; mats: number; mesh: number[][]; more: number; tri: number }
const FEATHERED = ['microraptor', 'quetzalcoatlus', 'ossar'], OLD = old as unknown as Record<string, Record<string, Then>>, level = (cast: string) => CASTS[cast]!.text.replace(/^place .*$/m, '');
/**
 * The old program ran on the machine's own sines and powers; the core has its own, the same on every machine, so that a creature is the same everywhere. Where the two differ in the last place, a sliver of skin at some
 * threshold is cut or not: one to four points among 24 000 to 170 000 in the twenty-nine bodies measured. Outline and size are held below.
 */
const close = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${what}: ${a}, then ${b}`).toBeLessThanOrEqual(by);
/** Every body of one cast, or of several, at the moments that were kept. The same record at the same moment is asked once. */
export function castsHold(names: readonly string[]): void {
  const keys = Object.keys(OLD).filter(k => names.includes(k.slice(0, k.lastIndexOf(' '))));
  const asked = (key: string) => {
    const i = key.lastIndexOf(' '), file = key.slice(0, i);
    return { file, t: Number(key.slice(i + 1)), text: level(file) };
  };
  it.each(keys)('%s s: names every body of the old program', key => {
    expect(bodiesOf(asked(key).text).filter(l => l.kind === 'animal').map(l => l.name).sort()).toEqual(Object.keys(OLD[key]!).sort());
  });
  it.each(keys.flatMap(key => Object.keys(OLD[key]!).map(name => [key, name] as const)))('%s s: %s as the old program grew it', (key, name) => {
    const was = OLD[key]![name]!, { file, t, text } = asked(key);
    const g = grown({ file, name, text, t, pull: 9.81 }, { px: 1 }), tag = `${key} ${name}`; close(g.points, was.points, 4, tag); expect(Math.abs(g.mass / was.kg - 1), tag).toBeLessThan(2e-3);
    expect(g.scene.mesh.length, tag).toBe(was.more); // Feathers were drawn as many as the old camera could tell apart; here they follow the level. Bodies without them have every triangle of the old.
    const kind = bodiesOf(text).find(l => l.name === name)!.opt.kind![0]!.split(':')[0]!; if (!FEATHERED.includes(kind)) close(g.scene.mesh.reduce((s, m) => s + m.nt, 0), was.tri, 8, tag);
    was.mesh.forEach((w, k) => {
      const M = g.scene.mesh[k]!, mean = (a: ArrayLike<number>, by = 1) => [0, 1, 2].map(c => { let v = 0; for (let j = 0; j < M.nv; j++) v += a[3 * j + c]!; return by * v / M.nv; }), size = Math.hypot(...[0, 1, 2].map(c => was.mesh[0]![14 + c]! - was.mesh[0]![11 + c]!)); close(M.nv, w[0]!, k ? 0 : 24, `${tag} mesh ${k}`); close(M.nt, w[1]!, k ? 0 : 8, `${tag} mesh ${k}`);
      [...mean(M.p.a).map(v => v / size), ...mean(M.q.a), ...mean(M.c.a, 128)].forEach((v, c) => expect(Math.abs(v - w[c + 2]! / (c < 3 ? size : 1)), `${tag} mesh ${k}, number ${c}`).toBeLessThan([1e-4, 2e-3, 0.5][Math.floor(c / 3)]!));
    });
  }, 900_000);
}
