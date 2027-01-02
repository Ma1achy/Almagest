import { expect, it } from 'vitest';
import { len, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { CELLS, direction, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { present } from '../../../names/present';
import { FlatRows } from '../../../../../src/engine/render/debug-picture/rows';
import { pageBoxes, pagesIn, runsIn, unboundedIn, walksIn } from '../../../../../src/engine/render/ground/strip-pages';
import { FACETS, GROUND_SIDE, SOIL_WORDS, HEADER, SHELL_AT, soilRows } from '../../../../../src/engine/render/matter/surface/soil';
import { cutToPass, groundStrips, packed, PAGES_PER_PASS, WALKS_PER_PASS } from '../../../../../src/engine/render/things/hits/strips';

// source: shots.json w-europa-ridges, 1500 m over a ball of 1561 km, eight degrees down, 36 degrees high
const RADIUS_M = 1.561e6, HIGH_M = 1500, [WIDTH, HEIGHT] = [960, 600] as const, FOCAL_PX = HEIGHT / 2 / Math.tan(35.9834 / 2 * Math.PI / 180), SHELL_M = 200;
const eyeM: Vector3 = [0, 0, RADIUS_M + HIGH_M], pitch = -8 * Math.PI / 180;
const right: Vector3 = [1, 0, 0], ahead: Vector3 = [0, Math.cos(pitch), Math.sin(pitch)], down: Vector3 = [0, Math.sin(pitch), -Math.cos(pitch)];
const on = (axis: Vector3, p: Vector3) => axis[0] * p[0] + axis[1] * p[1] + axis[2] * p[2];
const seen = (p: Vector3) => { const d: Vector3 = [p[0] - eyeM[0], p[1] - eyeM[1], p[2] - eyeM[2]], z = on(ahead, d); return { x: WIDTH / 2 + FOCAL_PX * on(right, d) / z, y: HEIGHT / 2 + FOCAL_PX * on(down, d) / z, z }; };

const seenRow = (p: Vector3) => seen(p).y;

interface Tile { face: number; level: number; i: number; j: number }
const pointsOf = ({ face, level, i, j }: Tile) => Array.from({ length: (GROUND_SIDE + 1) ** 2 }, (_, n): Vector3 =>
  scale(unit(direction(face, nodeAt(level, (i + n % (GROUND_SIDE + 1) / GROUND_SIDE) * CELLS), nodeAt(level, (j + Math.floor(n / (GROUND_SIDE + 1)) / GROUND_SIDE) * CELLS)) as Vector3), RADIUS_M));

function ground() {
  const pages: Vector3[][] = [];
  const open = (tile: Tile) => {
    const pointsM = pointsOf(tile), nearM = Math.min(...pointsM.map(p => len([p[0] - eyeM[0], p[1] - eyeM[1], p[2] - eyeM[2]])));
    const wideM = texelM(RADIUS_M, tile.level) * CELLS, away = Math.max(HIGH_M, nearM - wideM);
    if (pointsM.every(p => on(unit(p), eyeM) < RADIUS_M - wideM) && tile.level > 3) return;
    if (tile.level > 2 && pointsM.every(p => seen(p).z < -wideM)) return;
    if (texelM(RADIUS_M, tile.level) * FOCAL_PX / away <= 2) { pages.push(pointsM); return; }
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) open({ face: tile.face, level: tile.level + 1, i: 2 * tile.i + a, j: 2 * tile.j + b });
  };
  for (let face = 0; face < 6; face++) open({ face, level: 0, i: 0, j: 0 });
  const made = new FlatRows(SOIL_WORDS, pages.length), soil = new FlatRows(SOIL_WORDS);
  for (const pointsM of pages) {
    const at = made.next(), rows = soilRows({ pointsM, names: ['ice'], shares: new Float32Array(pointsM.length), radiusM: RADIUS_M } as never, new Float32Array(4 * pointsM.length));
    made.words.set(rows, at + HEADER);
    made.words[at + 3] = 0;
    made.floats.set([-SHELL_M, SHELL_M], at + SHELL_AT);
    made.dirty(at);
  }
  soil.apply(present(made.take() ?? null));
  soil.flush(true, () => {});
  return { pages, made, soil };
}

const floats = new Float32Array(24);
floats.set(right, 8); floats[11] = FOCAL_PX; floats.set(down, 12); floats[15] = 1; floats.set(ahead.map(x => -x), 16);
const view = { rows: { stride: 24, floats }, eye: () => eyeM } as unknown as FlatView;

it('draws in each strip every page that touches it, and few of the others', () => {
  const { pages, soil } = ground(), boxes = pageBoxes(soil, view, [WIDTH, HEIGHT]), all = [{ firstPage: 0, pages: pages.length, vertices: 3 * FACETS }];
  const strips = groundStrips(WIDTH, HEIGHT).flatMap(strip => cutToPass(strip, one => Math.max(walksIn(all, boxes, one) / WALKS_PER_PASS, pagesIn(all, boxes, one) / PAGES_PER_PASS))), drawn = strips.map(strip => runsIn(all, boxes, strip));
  for (const [slot, pointsM] of pages.entries()) for (const up of [-SHELL_M, 0, SHELL_M]) for (const p of pointsM) {
    const { x, y, z } = seen(scale(p, 1 + up / RADIUS_M));
    if (z <= 0 || x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) continue;
    const strip = strips.findIndex(({ rowStart, rowCount, left, wide }) => y >= rowStart && y < rowStart + rowCount && x >= left && x < left + wide);
    expect(drawn[strip]!.some(({ firstPage, pages: n }) => slot >= firstPage && slot < firstPage + n)).toBe(true);
  }
  const counts = drawn.map(runs => runs.reduce((sum, run) => sum + run.pages, 0));
  expect(counts.reduce((a, b) => a + b, 0)).toBeLessThan(0.3 * pages.length * strips.length);
  for (const [i, a] of strips.entries()) for (const b of strips.slice(i + 1)) expect(a.rowStart === b.rowStart && a.left < b.left + b.wide && b.left < a.left + a.wide, 'no pixel twice').toBe(false);
  for (const strip of strips) if (strip.wide >= 128) {
    expect(walksIn(all, boxes, strip)).toBeLessThanOrEqual(WALKS_PER_PASS);
    expect(pagesIn(all, boxes, strip)).toBeLessThanOrEqual(PAGES_PER_PASS);
  }
});

it('draws nothing in a strip that no page touches', () => {
  expect(cutToPass({ rowStart: 0, rowCount: 32, left: 0, wide: WIDTH }, () => 0)).toEqual([]);
  expect(cutToPass({ rowStart: 0, rowCount: 32, left: 0, wide: WIDTH }, ({ wide }) => wide / 240).map(({ left, wide }) => [left, wide])).toEqual([[0, 240], [240, 240], [480, 240], [720, 240]]);
});

it('lets pieces share a pass within its bound, each once and in order', () => {
  const shares = [.2, .3, .5, .1, 1.4, .6, .5], passes = packed(shares.map((share, id) => ({ share, id })));
  expect(passes.map(pieces => pieces.map(({ id }) => id))).toEqual([[0, 1, 2], [3], [4], [5], [6]]);
});

it('follows a page whose rows are changed in place, and tells of one that has no bound', () => {
  const { made, soil } = ground(), before = pageBoxes(soil, view, [WIDTH, HEIGHT]), all = [{ firstPage: 0, pages: soil.count }], box = (of: typeof before, slot: number) => [...of.subarray(5 * slot, 5 * slot + 5)];
  expect(unboundedIn(all, before)).toBe(0);
  const seen = Array.from({ length: soil.count }, (_, slot) => slot).filter(slot => Number.isFinite(box(before, slot)[0])), [a, b] = [seen[0]!, seen.at(-1)!];
  const send = (slot: number, words: Uint32Array) => { made.words.set(words, slot * SOIL_WORDS); made.dirty(slot * SOIL_WORDS); }, row = (slot: number) => made.words.slice(slot * SOIL_WORDS, (slot + 1) * SOIL_WORDS), held = [row(a), row(b)] as const;
  send(a, held[1]);
  send(b, held[0]);
  soil.apply(present(made.take() ?? null));
  soil.flush(false, () => {});
  const after = pageBoxes(soil, view, [WIDTH, HEIGHT]);
  expect(box(before, a)).not.toEqual(box(before, b));
  expect([box(after, a), box(after, b)]).toEqual([box(before, b), box(before, a)]);
  send(a, new Uint32Array(SOIL_WORDS));
  soil.apply(present(made.take() ?? null));
  soil.flush(false, () => {});
  const without = pageBoxes(soil, view, [WIDTH, HEIGHT]);
  expect(unboundedIn(all, without)).toBe(1);
  expect(unboundedIn([{ firstPage: a + 1, pages: soil.count - a - 1 }], without), 'a row that no run draws').toBe(0);
  expect(box(without, a)).toEqual([-Infinity, Infinity, -Infinity, Infinity, 1]);
});

it('keeps the bound of the row that the chip draws while the row that comes after it waits', () => {
  const { made, soil } = ground(), chip = soil.words.slice(), send = (from: number, to: number) => { chip.set(soil.words.subarray(from, to), from); };
  const boxes = () => pageBoxes(soil, view, [WIDTH, HEIGHT]), box = (of: Float32Array, slot: number) => [...of.subarray(5 * slot, 5 * slot + 5)], start = boxes();
  const seen = Array.from({ length: soil.count }, (_, slot) => slot).filter(slot => Number.isFinite(box(start, slot)[0])), [a, b] = [seen[0]!, seen.at(-1)!];
  // the middles of the facets as the chip holds them, and the rows of the picture they fall in
  const drawnRows = (slot: number) => { const at = slot * SOIL_WORDS + HEADER, cells = new Int32Array(chip.buffer), floats = new Float32Array(chip.buffer); return Array.from({ length: FACETS }, (_, i) => seenRow([0, 1, 2].map(k => cells[at + 12 * i + 4 + k]! * 512 + floats[at + 12 * i + k]!) as Vector3)); };
  const holds = (slot: number) => { const [top, bottom] = box(boxes(), slot) as [number, number]; for (const y of drawnRows(slot)) expect(y >= top && y <= bottom).toBe(true); };
  const next = made.words.slice(b * SOIL_WORDS, (b + 1) * SOIL_WORDS);
  made.words.set(next, a * SOIL_WORDS);
  made.dirty(a * SOIL_WORDS);
  soil.apply(present(made.take() ?? null));
  for (let frame = 0; frame < 3; frame++) { expect(box(boxes(), a), `frame ${frame}`).toEqual(box(start, a)); holds(a); }
  soil.flush(false, send);
  expect(box(boxes(), a)).toEqual(box(start, b));
  holds(a);
  made.dirty(a * SOIL_WORDS);
  soil.apply(present(made.take() ?? null));
  soil.flush(false, send);
  made.words.set(made.words.slice(seen[1]! * SOIL_WORDS, (seen[1]! + 1) * SOIL_WORDS), a * SOIL_WORDS);
  made.dirty(a * SOIL_WORDS);
  soil.apply(present(made.take() ?? null));
  expect(box(boxes(), a), 'sent and written over before anyone asked: drawn everywhere, not by a wrong bound').toEqual([-Infinity, Infinity, -Infinity, Infinity, 1]);
  soil.flush(false, send);
  holds(a);
});
