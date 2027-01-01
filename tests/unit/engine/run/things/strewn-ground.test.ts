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
  const h = groundHeight(worldFor(dry, R), levelOf(0.05)), b = groundHeight(worldFor(bare, R), levelOf(0.05)), edge = 2 * 700 / n - 1, step = 0.1 / R, line = Array.from({ length: 400 }, (_, i) => { const d = at(edge + (i - 200) * step, 0.0123); return h(d) - b(d); });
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
it('puts the maker\'s stones on that ground at any place, each in one cell', () => {
  const body = { id: 'w', radiusM: R, gravity: 3.71, land: dry }, level = cellLevel(R, groundPieces.place!.layers[3]!.cellM), a = faceOf(at(0.0311, 0.0123)), seen = new Set<string>(), h = groundHeight(worldFor(dry, R), levelOf(0.1)); let count = 0;
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]] as const) {
    const cell = { frame: 'w/ground', level, at: [a.face, Math.floor((a.u + 1) / 2 * 2 ** level) + dx, Math.floor((a.v + 1) / 2 * 2 ** level) + dy] as const, layer: 3 }, fields = fieldsWith([groundPieces], groundOfCell(dry, R, cell));
    expect(madeCell(body, cell, () => 0)!.maker).toBe('wide mars');
    const items = [...groundPieces.place!.items({ seed: 4, settings: {}, body, fields, chance: () => 0.5, chanceIn: () => () => 0.5 } as never, cell)];
    for (const it of items) for (const p of it.pieces!) {
      count++; const o = it.place.offset, v = inFrame(it.place.turn, p.at), q = o.map((x, i) => x + v[i]!) as Vector3, r = Math.hypot(...q), d = q.map(x => x / r) as Vector3, over = r - R - h(d);
      expect(over).toBeGreaterThan(-0.6 * p.sizeM - 0.15); expect(over).toBeLessThan(1.5 * p.sizeM + 0.5);
      const key = d.map(x => x.toFixed(9)).join(); expect(seen.has(key)).toBe(false); seen.add(key);
    }
  }
  expect(count).toBeGreaterThan(20);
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
