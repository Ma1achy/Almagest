import { expect, it } from 'vitest';
import { cellLevel } from '../../../../../src/engine/run/things/place';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import { madeCell } from '../../../../../src/engine/run/things/ground/made';
import { inFrame } from '../../../../../src/core/physics/frames/stand';
import { Things } from '../../../../../src/engine/run/things/index';
import { groundPieces } from '../../../../../src/kinds/land/ground-pieces/world';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { CELLS, STORE, direction, faceOf, texelM } from '../../../../../src/core/math/geometry/cube';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { PAINTED } from '../../../../../src/makers/land/planet-sites/made/placed';
import { groundHeight } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { blockLevel } from '../../../../../src/makers/land/planet-sites/made/strewn';
import { twoSuns } from '../../../../../src/engine/simulate/worlds/scene';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';

const R = 3.3895e6, dry = { seed: 4, gravity: 3.71, oldestGyr: 3.85, strewn: 'mars' as const }, bare = { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, levelOf = (m: number) => Math.round(Math.log2(texelM(R, 0) / m));
const at = (u: number, v: number): Vector3 => [...direction(2, u, v)] as Vector3, n = 2 ** blockLevel(R);

it('has no step where one block of the old ground goes over into the next', () => {
  const h = groundHeight(worldFor(dry, R), levelOf(0.05)), b = groundHeight(worldFor(bare, R), levelOf(0.05)), edge = 2 * 700 / n - 1, step = 0.025 / R, line = Array.from({ length: 1600 }, (_, i) => { const d = at(edge + (i - 800) * step, 0.0123); return h(d) - b(d); });
  for (let i = 1; i < line.length; i++) expect(Math.abs(line[i]! - line[i - 1]!)).toBeLessThan(0.06);
  expect(Math.max(...line) - Math.min(...line)).toBeGreaterThan(0.1); expect(Math.max(...line.map(Math.abs))).toBeLessThan(6);
});
it('gives fine pages the maker\'s colours and relief, and leaves the far ones alone', () => {
  const level = levelOf(0.02), a = faceOf(at(0.0311, 0.0123)), i = Math.floor((a.u + 1) / 2 * 2 ** level), j = Math.floor((a.v + 1) / 2 * 2 ** level), p = makePage(worldFor(dry, R), a.face, level, i, j), q = makePage(worldFor(dry, R), a.face, level, i + 1, j);
  expect(p.names[0]).toBe(PAINTED);
  for (let y = 0; y < STORE; y += 7) { const l = 2 * (y * STORE + CELLS + 1), r = 2 * (y * STORE + 1); expect(p.height[l]! + p.midM).toBeCloseTo(q.height[r]! + q.midM, 2); }
  const red = Array.from({ length: STORE * STORE }, (_, k) => (p.share[4 * k]! / 255) ** 2), mean = red.reduce((x, y) => x + y, 0) / red.length; expect(mean).toBeGreaterThan(0.12); expect(mean).toBeLessThan(0.6);
  const far = levelOf(200), k = Math.floor((a.u + 1) / 2 * 2 ** far), m = Math.floor((a.v + 1) / 2 * 2 ** far); expect(makePage(worldFor(dry, R), a.face, far, k, m)).toEqual(makePage(worldFor(bare, R), a.face, far, k, m));
});
it('puts the maker\'s stones on that ground at any place, or on stones that lie there, each in one cell', () => {
  const body = { id: 'w', radiusM: R, gravity: 3.71, land: dry }, a = faceOf(at(0.0311, 0.0123)), seen = new Set<string>(), h = groundHeight(worldFor(dry, R), levelOf(0.1));
  const stonesOf = (layer: number, away: readonly (readonly [number, number])[]) => away.flatMap(([dx, dy]) => {
    const level = cellLevel(R, groundPieces.place!.layers[layer]!.cellM), side = 2 ** level;
    const cell = { frame: 'w/ground', level, at: [a.face, Math.floor((a.u + 1) / 2 * side) + dx, Math.floor((a.v + 1) / 2 * side) + dy] as const, layer }, fields = fieldsWith([groundPieces], groundOfCell(dry, R, cell));
    expect(madeCell(body, cell, () => 0)!.maker).toBe('wide mars');
    const items = [...groundPieces.place!.items({ seed: 4, settings: {}, body, fields, chance: () => 0.5, chanceIn: () => () => 0.5 } as never, cell)];
    return items.flatMap(it => it.pieces!.map(p => {
      const o = it.place.offset, v = inFrame(it.place.turn, p.at), q = o.map((x, i) => x + v[i]!) as Vector3, r = Math.hypot(...q);
      return { q, r, d: q.map(x => x / r) as Vector3, sizeM: p.sizeM };
    }));
  });
  const around = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => [x, y] as const)), stones = stonesOf(3, [[0, 0], [1, 0], [0, 1]]), all = [1, 2, 3].flatMap(layer => stonesOf(layer, around));
  const rests = ({ q, r, d, sizeM }: typeof all[number]): boolean => r - R - h(d) < 1.5 * sizeM + 0.5
    || all.some(s => s.r < r && Math.hypot(s.q[0] - q[0], s.q[1] - q[1], s.q[2] - q[2]) < (s.sizeM + sizeM) / 2 && rests(s));
  for (const stone of stones) {
    expect(stone.r - R - h(stone.d)).toBeGreaterThan(-0.6 * stone.sizeM - 0.15); expect(rests(stone)).toBe(true);
    const key = stone.d.map(x => x.toFixed(9)).join(); expect(seen.has(key)).toBe(false); seen.add(key);
  }
  expect(stones.length).toBeGreaterThan(20);
});
it('is switched on by the scene\'s own record, and a tool\'s word goes before it', () => {
  const t = new Things(), s = twoSuns(), w = s.spheres.find(x => x.id === 'world')!;
  t.follow(WORLD_KINDS, s);
  expect(t.chosen).toEqual({ 'rock-wall': {} });
  w.land = { ...w.land!, strewn: 'mars' };
  t.follow(WORLD_KINDS, s);
  expect(Object.keys(t.chosen).sort()).toEqual(['ground-pieces', 'rock-wall']);
  expect(t.none).toBe(false);
  t.chosen = {}; expect(t.none).toBe(true); t.chosen = null; expect(t.none).toBe(false); t.follow(WORLD_KINDS, null); expect(t.none).toBe(true);
  expect(WORLD_KINDS.some(k => k.id === 'red-deer')).toBe(false);
});
