/** A place of cloud/ground-close put into a world's pages: the maker is asked, whole; nothing of it is worked out again here. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { aboutPlace, baseAt, classM, EACH, GROUND, GROUND_MAKER, groundAt, PIECE, piecesIn, SKIN, skinOf } from '../../../../src/makers/ground/core';
import { groundOfCell, fieldsWith } from '../../../../src/engine/fields/near';
import { cellLevel, placeContext, settingsOf } from '../../../../src/engine/place';
import type { AnyKind } from '../../../../src/engine/kind';
import { inFrame } from '../../../../src/engine/level/stand';
import { ballMesh } from '../../../../src/engine/surface/ball';
import { groundPieces, CLASSES, lumpOf } from '../../../../src/kinds/ground-pieces/index';
import { looseStones } from '../../../../src/kinds/loose-stones/index';
import { CELLS, STORE, faceOf, direction, nodeAt, texelM } from '../../../../src/core/math/cube';
import { makePage, type Page } from '../../../../src/kinds/planet/land/page/index';
import { PAINTED, onPlace, paintIn } from '../../../../src/kinds/planet/land/made/placed';
import { groundHeight, world, type Land } from '../../../../src/kinds/planet/land/ground/relief';

afterEach(() => new Promise(r => setTimeout(r, 0)));
const R = 3.3895e6, SITE: [number, number, number] = [0, -0.3085, -0.61244], land: Land = { seed: 4, gravity: 3.71, oldestGyr: 3.85, place: { maker: 'mars', at: SITE, heading: 0.7 } }, W = world(land, R), WILD = world({ ...land, place: undefined }, R);
const at = (x: number, y: number) => (y + 1) * STORE + x + 1, height = (p: Page, k: number) => p.midM + p.height[2 * k]!;
const name = (level: number, u = SITE[1], v = SITE[2]) => [Math.floor((u + 1) / 2 * 2 ** level), Math.floor((v + 1) / 2 * 2 ** level)] as const;

it('the maker answers with its own picture\'s camera, and stands on its own ground', () => {
  const a = aboutPlace('mars'); expect(a.fov).toBe(62); expect(a.shapes).toBe(8 * EACH);
  expect(a.eye[2] - baseAt('mars', [0, 0])[0]!).toBeCloseTo(1.7, 4); expect(a.look.slice(0, 2)).toEqual([-2.5, 12]);
  expect(aboutPlace('moon').shapes).toBe(2 * EACH);
});
it('lays the same pieces whoever asks, and none twice', () => {
  for (const maker of ['mars', 'moon'] as const) for (const l of [3, 5]) {
    const w = classM(l) * 24, all = piecesIn(maker, l, [-w, -w, w, w]), parts = [[-w, -w, 0, 0], [0, -w, w, 0], [-w, 0, 0, w], [0, 0, w, w]].map(b => piecesIn(maker, l, b as [number, number, number, number]));
    expect(all.length / PIECE).toBeGreaterThan(10); expect(parts.reduce((a, p) => a + p.length, 0)).toBeCloseTo(all.length, -2);
    // By place: the lattice's own numbers meet here and there.
    const own = (p: Uint32Array) => Array.from({ length: p.length / PIECE }, (_, i) => `${p[PIECE * i]},${p[PIECE * i + 1]}`), f = new Float32Array(all.buffer);
    const mine = own(all), theirs = parts.flatMap(own); expect(new Set(mine).size).toBe(mine.length); expect(theirs.filter(h => mine.includes(h)).length / mine.length).toBeGreaterThan(0.97);
    for (let i = 0; i < all.length; i += PIECE) { expect(f[i + 3]!).toBeLessThanOrEqual(classM(l)); expect(f[i + 3]!).toBeGreaterThanOrEqual(classM(l) / 2); }
  }
}, 60000);
it('gives a shape along any ways: closed, faces outward, a colour everywhere', () => {
  const n = 600, ways = Array.from({ length: n }, (_, k) => { const z = 1 - 2 * (k + 0.5) / n, r = Math.sqrt(1 - z * z), t = k * 2.39996; return [r * Math.cos(t), r * Math.sin(t), z]; }).flat();
  for (const shape of [0, 17, 48 + 30, 96 + 14]) { const s = skinOf('mars', shape, ways, 0.05); expect(s.length).toBe(n * SKIN); let out = 0;
    for (let i = 0; i < n; i++) { const q = s.subarray(i * SKIN, (i + 1) * SKIN), r = Math.hypot(q[0]!, q[1]!, q[2]!); expect(r).toBeGreaterThan(0.03); expect(r).toBeLessThan(0.8); if (q[0]! * q[3]! + q[1]! * q[4]! + q[2]! * q[5]! > 0) out++; expect(q[6]!).toBeGreaterThan(0.005); expect(q[6]!).toBeLessThan(0.93); }
    expect(out / n).toBeGreaterThan(0.97); }
}, 60000);
it('stands in the pages of the ground as the maker gives it, height and colour', () => {
  for (const level of [18, 21, 24]) {
    const [i, j] = name(level), p = makePage(W, 0, level, i, j), lie = W.placed!.lie, texel = texelM(R, level); expect(p.names[0]).toBe(PAINTED);
    const points: number[] = [], nodes: number[] = [];
    for (let y = 0; y <= CELLS; y += 8) for (let x = 0; x <= CELLS; x += 8) { const q = onPlace(lie, direction(0, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), R); expect(q.share).toBe(1); points.push(q.x, q.y); nodes.push(at(x, y)); }
    const g = groundAt('mars', points, texel); let off = 0, colour = 0;
    nodes.forEach((k, n) => { off = Math.max(off, Math.abs(height(p, k) - W.placed!.level - g[GROUND * n]!)); for (let c = 0; c < 3; c++) colour = Math.max(colour, Math.abs((p.share[4 * k + c]! / 255) ** 2 - g[GROUND * n + 1 + c]!)); });
    // Asked for other points beside them the soil banks against the same stones: a few points may see one more at the page's rim.
    expect(off).toBeLessThan(0.02); expect(colour).toBeLessThan(0.05);
  }
}, 60000);
it('goes over into the land about it: no step at its edge, nothing beyond', () => {
  const level = 13, H = groundHeight(W, level), H0 = groundHeight(WILD, level), lie = W.placed!.lie, d = (r: number) => { const q = lie.mid.map((m, k) => m + lie.x[k]! * r / R) as [number, number, number], l = Math.hypot(...q); return q.map(x => x / l) as [number, number, number]; };
  expect(H(d(6000))).toBeCloseTo(H0(d(6000)), 6); let step = 0; for (let r = 3000; r < 5200; r += 20) step = Math.max(step, Math.abs(H(d(r + 20)) - H(d(r)))); expect(step).toBeLessThan(40);   // the maker's own hills rise 330 m there
  const [i, j] = name(level + 4, SITE[1] + 0.02); expect(makePage(W, 0, level + 4, i, j)).toEqual(makePage(WILD, 0, level + 4, i, j));
}, 60000);
it('meets its neighbours', () => {
  for (const level of [16, 20, 23]) { const [i, j] = name(level), p = makePage(W, 0, level, i, j), q = makePage(W, 0, level, i + 1, j); let h = 0, c = 0;
    for (let n = 0; n <= CELLS; n++) { h = Math.max(h, Math.abs(height(p, at(64, n)) - height(q, at(0, n)))); for (let k = 0; k < 3; k++) c = Math.max(c, Math.abs(p.share[4 * at(64, n) + k]! - q.share[4 * at(0, n) + k]!)); }
    expect(h).toBeLessThan(0.005); expect(c).toBeLessThan(6); }
}, 60000);
it('changes nothing of a world without a place', () => { const [i, j] = name(20); expect(makePage(WILD, 0, 20, i, j)).toEqual(makePage(world({ seed: 4, gravity: 3.71, oldestGyr: 3.85 }, R), 0, 20, i, j)); }, 60000);
it('gives each band its share of the three colours', () => { for (const um of [0.4, 0.465, 0.5, 0.55, 0.58, 0.61, 0.8]) expect(paintIn(um).reduce((a, b) => a + b)).toBeCloseTo(1, 9); expect(paintIn(0.61)).toEqual([1, 0, 0]); expect(paintIn(0.465)[2]).toBeCloseTo(1, 9); });
it('puts every piece of the maker down once, where the maker has it, and no loose stones among them', () => {
  const lie = W.placed!.lie, seen = new Map<string, number>(), layer = 4, d = classM(CLASSES[layer]!), level = cellLevel(R, 128 * d), n = 2 ** level, middle = faceOf([...lie.mid]), ci = Math.floor((middle.u + 1) / 2 * n), cj = Math.floor((middle.v + 1) / 2 * n);
  const ground = { body: 'b', frame: 'f', radiusM: R, gravity: 3.71, seed: 4, land, eyeM: [0, 0, 0] as [number, number, number] }; let worst = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cell = { frame: 'f', level, layer, at: [middle.face, ci + i, cj + j] as [number, number, number] }, of = (k: AnyKind) => [...k.place!.items(placeContext(k, cell, ground, fieldsWith([k], groundOfCell(land, R, cell)), settingsOf(k)), cell)];
    expect(of(looseStones)).toEqual([]);
    for (const item of of(groundPieces)) for (const s of item.pieces!) {
      const v = inFrame(item.place.turn, s.at), p = [0, 1, 2].map(q => item.place.offset[q]! + v[q]!) as [number, number, number], l = Math.hypot(...p), q = onPlace(lie, p.map(x => x / l) as [number, number, number], R), key = `${q.x.toFixed(2)},${q.y.toFixed(2)}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      // Its middle stands near the ground, not over it by more than its own size: unless it lies on another.
      worst = Math.max(worst, l - R - W.placed!.level - baseAt('mars', [q.x, q.y])[0]!);
    }
  }
  expect(seen.size).toBeGreaterThan(100); expect(Math.max(...seen.values())).toBe(1); expect(worst).toBeLessThan(3);
  const w = piecesIn('mars', CLASSES[layer]!, [-8, -8, 8, 8]), f = new Float32Array(w.buffer); let found = 0;
  for (let o = 0; o < w.length; o += PIECE) if ([-0.01, 0, 0.01].some(a => [-0.01, 0, 0.01].some(b => seen.has(`${(f[o]! + a).toFixed(2)},${(f[o + 1]! + b).toFixed(2)}`)))) found++;
  expect(found / (w.length / PIECE)).toBeGreaterThan(0.97);
}, 100000);
it('says which maker made what is kept between visits', () => {
  const made = ['ground', 'rivers'].map(f => createHash('sha256').update(readFileSync(new URL(`../../../../src/makers/ground/${f}.wasm`, import.meta.url))).digest('hex').slice(0, 12)).join('.');
  expect(GROUND_MAKER, 'a core has changed: write its new name into src/makers/ground/core.ts (tools/build-ground.sh does)').toBe(made);
  expect(Object.values(groundPieces.jobs!).every(j => j.keep?.startsWith(GROUND_MAKER))).toBe(true); expect(new Set(Object.values(groundPieces.jobs!).map(j => j.keep)).size).toBe(4);
});
it('has a rough body of the right shape with every piece, before any is made', () => {
  const ball = ballMesh(2).points;
  for (const id of [0, 48 + 14, 96 + 30]) {
    const w = piecesIn('mars', 3, [-60, -60, 60, 60]); let o = 0; while (o < w.length && Math.floor(w[o + 13]! / EACH) !== Math.floor(id / EACH)) o += PIECE;
    const s = lumpOf('mars', w, new Float32Array(w.buffer), o, [0, 0, 0]), own = skinOf('mars', w[o + 13]!, ball.flat(), 0.05); let off = 0;
    ball.forEach((_, i) => { off += Math.abs((s.rough[i >> 2]! >>> 8 * (i & 3) & 255) / 255 * 0.8 - Math.hypot(own[i * SKIN]!, own[i * SKIN + 1]!, own[i * SKIN + 2]!)) / 42; });
    expect(off).toBeLessThan(0.02);
  }
});
