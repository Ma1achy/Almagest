/** Lays the pieces of four views of the old maker as the engine does, for tools/planetary/ice-light.py. Bundle it, with ice.wasm beside it: node ice-dump.mjs OUT */
import { writeFileSync } from 'node:fs';
import { kindWords, wantWords, type IceKind, type Wanted } from '../../src/ice/kinds';
import { layIce } from '../../src/ice/work';

const about = { gm: 3.7931e16, j2: .0162907, radiusM: 60268e3 }, out = process.argv[2]!, W = 160;
const views: [string, IceKind, number, number, number, number, number][] = [['a100', 'A', .55, 128e6, 100, 158, -24], ['a13', 'A', .55, 128e6, 13, 165, -9], ['c5', 'C', .09, 83.2e6, 5, 160, -7], ['a-unlit', 'A', .55, 128e6, -11, 140, 8]];
writeFileSync(`${out}/views.json`, JSON.stringify(views.map(([name, kind, depth, r, alt, turn, pitch]) => {
  const a = turn * Math.PI / 180, want: Wanted = { eye: [0, 0, alt], heading: [Math.cos(a), Math.sin(a)], half: .75, near: 70, pixel: 2 * Math.tan(Math.PI / 6) / W, far: 1.2e4, fade: [.25, .8] }, m = layIce({ kind, depth, about, r, way: 1, want, t: 0 });
  writeFileSync(`${out}/${name}.words`, m.words); const { words, ...rest } = m;
  return { name, kind, r, alt, turn, pitch, W, ...rest, count: words.length, spot: { ...m.spot, words: [...m.spot.words] }, want: [...wantWords(want)], bare: [...kindWords(kind, depth, about, r)] };
})));
