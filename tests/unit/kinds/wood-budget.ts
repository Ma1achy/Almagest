import { inPixels } from '../../../src/engine/choose';
import type { Made } from '../../../src/engine/kind';
import type { Seen } from '../../../src/engine/items';
import { jobKey } from '../../../src/engine/jobs';
import { Chooser, Detail, NEAR_M, Refused, cornersOf, pictureCorners, within } from '../../../src/engine/surface/draws';
import { boxOf } from '../../../src/engine/surface/frame';
import { tree, type treeAt } from '../../../src/kinds/tree';

export function woodBudget(oak: ReturnType<typeof treeAt>, meshes: Map<string, Made>) {
  // source: tree.test.ts, closed wood, and the former distances in tree/index.ts.
  const focalPx = 1700, camera = { width: 1962, height: 1104 }, before = [.6, .16, .08, .04, .01, .004, .0012, .0003];
  const previous = { ...tree, detailScale: undefined, levels: tree.levels.map((l, i) => ({
    ...l, error: () => ({ lengthM: i < 4 ? Math.max(before[i]! * Math.min(1, oak.data.tallM / 20), .01 * 1.2 ** (4 - i)) : before[i]!, light: .01 }),
  })) };
  const frames = new Map([...meshes].map(([name, m]) => [jobKey(tree, name, oak.data.form), {
    error: m.error, index: m.index.length, words: m.words.length, indexAt: 0, wordsAt: 0,
  }]));
  const residents = { has: (key: string) => frames.has(key), use: (key: string) => frames.get(key), error: (key: string) => frames.get(key)?.error, regions: () => undefined };
  const chooser = new Chooser(residents as never, () => { throw new Error('Already made'); }, {} as never, new Refused(() => 1e8));
  function frame(kind: typeof tree, aim?: number) {
    const items: Seen[] = [], reachM = oak.data.reachM;
    for (let x = -455; x <= 455; x += 13) for (let y = 6; y <= 455; y += 13) {
      const originM = Math.hypot(x, y, 1.7), distM = Math.max(0, originM - reachM);
      if (originM > oak.data.seenM || Math.abs(x) > y * .577 + 8) continue;
      items.push({ at: [x, -1.7, -y], axes: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], distM, originM,
        own: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], offset: [x, y, 0],
        entry: { kind, item: oak, key: x + ',' + y, reachM, came: -Infinity, cell: { frame: oak.place.frame, at: [0, 0, 0], level: 0 } } });
    }
    let cut = 0, errorPx = 0;
    const list = within(new Detail().of(px => {
      errorPx = px;
      return items.flatMap(s => chooser.of(s, {} as never, d => inPixels(d, focalPx, px), p => boxOf(p, camera, focalPx, NEAR_M))).filter(d => d.box);
    }, undefined, aim), () => cut++);
    const byLevel = kind.levels.map((_, i) => list.reduce((n, d) => n + (d.level === i ? cornersOf(d) / 3 : 0), 0));
    return { triangles: byLevel.reduce((sum, n) => sum + n, 0), byLevel, draws: list.length, trees: new Set(list.map(d => d.seen)).size, cut, errorPx };
  }
  const aim = pictureCorners(camera);
  return { before: frame(previous), previousAtAim: frame(previous, aim), measured: frame(tree), after: frame(tree, aim) };
}
