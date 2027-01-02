import { describe, expect, it } from 'vitest';
import { add, scale, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import readCode from '../../../../../../src/engine/render/volume/kept-sky/shaders/read.wgsl?raw';
import texelCode from '../../../../../../src/engine/render/volume/kept-sky/shaders/texel.wgsl?raw';
import { above, directionIn, EDGE_TEXELS, levelFor, nameOf, placeOf, SLOT_TEXELS, TILE_TEXELS, tileAt, tilesInView, tileView, type SkyView } from '../../../../../../src/engine/render/volume/kept-sky/faces';
import { skyGrid } from '../../../../../../src/engine/render/volume/kept-sky/grid';
import { COARSE_SLOTS, COARSEST_LEVEL, everyTile, KeptTiles, LEAST_APART, levelWithin, ROWS_A_TILE, wayHeld } from '../../../../../../src/engine/render/volume/kept-sky/tiles';
import { LISTS, tileFrame, tileList, tileViews, VIEW_FLOATS } from '../../../../../../src/engine/render/volume/kept-sky/tile-picture';
import { able, runNative } from '../../../../helpers/native';

const ARCSECOND = Math.PI / 180 / 3600, NONE: Vector3 = [0, 0, 0];
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function viewAt(ahead: Vector3, fieldRad: number, width = 192, height = 108): SkyView {
  const forward = unit(ahead), right = unit(cross(forward, Math.abs(forward[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return { forward, right, down: cross(forward, right), focalPx: height / 2 / Math.tan(fieldRad / 2), width, height };
}
const WAYS: readonly Vector3[] = [[1, 0.2, 0.1], [-0.3, 0.9, 0.5], [1, 1, 0.3], [0.2, -0.1, -1], [1, 1, 1]];
const FIELDS = [Math.PI / 3, 0.1, ARCSECOND * 60, ARCSECOND, ARCSECOND * 1e-3, ARCSECOND * 1e-6];

function keep(view: SkyView, apart?: number, slots = 4096) {
  const level = levelFor(view), { seen } = tilesInView(view, level), tiles = new KeptTiles(slots, 1);
  for (const tile of [...everyTile(COARSEST_LEVEL), ...seen]) if (!tiles.get(tile)) tiles.put(tile, tiles.slotFor(tile)!, NONE, 0, apart);
  return { level, seen, tiles };
}

describe('the kept sky: tiles', () => {
  it('has each texel of a tile look where the face has it', () => {
    for (const level of [1, 5, 12]) for (const way of WAYS) {
      const tile = tileAt(way, level), view = tileView(tile), across = TILE_TEXELS * 2 ** level;
      for (const [px, py] of [[EDGE_TEXELS, EDGE_TEXELS], [33, 40], [SLOT_TEXELS - 3, SLOT_TEXELS - 3]] as const) {
        const { face, u, v } = placeOf(directionIn(view, px, py));
        expect(face).toBe(tile.face);
        expect(u * across - TILE_TEXELS * tile.x + EDGE_TEXELS).toBeCloseTo(px + 0.5, 3);
        expect(v * across - TILE_TEXELS * tile.y + EDGE_TEXELS).toBeCloseTo(py + 0.5, 3);
      }
    }
  });
  it('covers a view with about as many tiles however long the lens', () => {
    const counts = FIELDS.slice(1).flatMap(field => WAYS.map(way => { const view = viewAt(way, field, 1920, 1080); return tilesInView(view, levelFor(view)).seen.length; }));
    expect(Math.min(...counts)).toBeGreaterThan(100);
    expect(Math.max(...counts)).toBeLessThan(2400);
  });
  it('makes the coarse sky first, that of the view before the rest, then all that is seen, and stops where the light is smooth', () => {
    const view = viewAt(WAYS[0]!, 1), level = levelFor(view), { seen, round } = tilesInView(view, level), ask = { seen, round, level, eye: NONE, held: 1 };
    const tiles = new KeptTiles(4096, 1), first = tiles.wanted(ask, 1e4), ranks = first.map(tile => tile.level);
    const first24 = new Set(seen.map(tile => nameOf(above(tile, COARSEST_LEVEL)))).size;
    expect(ranks.slice(0, first24).every(at => at === COARSEST_LEVEL)).toBe(true);
    expect(first24).toBeLessThan(6);
    expect(new Set(first.slice(0, first24).map(nameOf))).toEqual(new Set(seen.map(tile => nameOf(above(tile, COARSEST_LEVEL)))));
    expect(ranks.lastIndexOf(COARSEST_LEVEL), 'a picture that marches a galaxy waits for all six').toBe(5);
    expect(ranks.indexOf(level)).toBeGreaterThan(ranks.indexOf(level - 2));
    for (const tile of everyTile(COARSEST_LEVEL)) tiles.put(tile, tiles.slotFor(tile)!, NONE, 0, LEAST_APART / 2);
    expect(tiles.wanted(ask, 1e4)).toEqual([]);
  });
  it('makes a tile anew when the eye has gone half a pixel of this lens, and not before', () => {
    const view = viewAt(WAYS[0]!, 1), { level, seen, tiles } = keep(view), held = wayHeld(10, view.focalPx), ask = { seen, round: [], level, held };
    expect(tiles.wanted({ ...ask, eye: [0.9 * held, 0, 0] }, 1e4).every(tile => !tiles.get(tile))).toBe(true);
    expect(tiles.wanted({ ...ask, eye: [1.1 * held, 0, 0] }, 1e4).filter(tile => tiles.get(tile)).length).toBe(tiles.count);
  });
  it('gives a small device a coarser sky and never a hole', () => {
    const view = viewAt(WAYS[0]!, 1, 1920, 1080), count = (level: number) => tilesInView(view, level).seen.length, finest = levelFor(view);
    expect(levelWithin(count, finest, 2048)).toBe(finest);
    expect(levelWithin(count, finest, 400)).toBeLessThan(finest);
    const tiles = new KeptTiles(30, 1);
    for (const tile of everyTile(COARSEST_LEVEL)) tiles.put(tile, tiles.slotFor(tile)!, NONE, 0);
    for (const tile of everyTile(3)) { tiles.touch([tile]); const slot = tiles.slotFor(tile); if (slot !== undefined) tiles.put(tile, slot, NONE, 0); }
    expect(tiles.whole).toBe(true);
    expect(tiles.count).toBeLessThanOrEqual(30);
    tiles.dropFiner(0);
    expect([tiles.whole, tiles.count, tiles.room]).toEqual([true, 6, 6]);
    expect(tiles.slotFor(everyTile(3)[0]!)).toBeUndefined();
  });
});

describe('the kept sky: a tile as a picture of its own', () => {
  it('looks the same way in every space of the picture, from the same eye', () => {
    const camera = viewAt(WAYS[1]!, 1), turned = (v: Vector3): Vector3 => [-v[1], v[0], v[2]], rows = new Float32Array(2 * VIEW_FLOATS), eye: Vector3 = [3, -2, 0.5];
    [(v: Vector3) => v, turned].forEach((into, i) => rows.set([...into(eye), 0, 0, 0, 0, 0, ...into(camera.right), 9, ...into(camera.down), 1, ...into(scale(camera.forward, -1)), 0.25], i * VIEW_FLOATS));
    const tile = tileAt(WAYS[2]!, 4), view = tileView(tile), out = tileViews(rows, 0, tile);
    for (const [i, into] of [(v: Vector3) => v, turned].entries()) {
      const at = (from: number) => [...out.slice(i * VIEW_FLOATS + from, i * VIEW_FLOATS + from + 3)] as Vector3;
      const way = add(add(scale(at(8), 20), scale(at(12), -11)), scale(at(16), -view.focalPx)), wanted = into(scale(directionIn(view, 53.5, 22.5), view.focalPx));
      const from = add(into(eye), scale(into(camera.forward), -0.25));
      for (let k = 0; k < 3; k++) { expect(way[k]! / view.focalPx).toBeCloseTo(wanted[k]! / view.focalPx, 5); expect(at(0)[k]).toBeCloseTo(from[k]!, 5); }
      expect(out[i * VIEW_FLOATS + 19]).toBe(0);
    }
  });
  it('holds the volumes of the picture and no point', () => {
    const list = tileList([40, 45]), frame = tileFrame(tileAt(WAYS[0]!, 3), list);
    expect([...list.words.slice(4, 8)]).toEqual([8, 4 * LISTS, 0, 2]);
    expect([...list.words.slice(4 * LISTS, 4 * LISTS + 2)]).toEqual([(10 << 28 | 40) >>> 0, (10 << 28 | 45) >>> 0]);
    expect(list.words.slice(list.pxInfoOffset).some(word => word !== 0)).toBe(false);
    expect(frame.focalPx).toBe(TILE_TEXELS / 2 * 8);
  });
});

const HEAD = `
@group(0) @binding(0) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage, read> ask: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
`;
const plain = (code: string) => code.replace(/^\/\/\s*#import\s+.+$/gm, '');
const code = (main: string) => [HEAD, plain(texelCode), plain(readCode), main].join('\n');

describe.skipIf(!able)('the kept sky: what the chip reads', () => {
  it.each(FIELDS)('finds the texel of every pixel in a field %s rad high', field => {
    for (const way of WAYS) {
      const view = viewAt(way, field), { level, seen, tiles } = keep(view), { rows } = skyGrid(tiles, view, seen, level, NONE, 10)!;
      const pixels = Array.from({ length: 400 }, (_, i): [number, number] => [(i * 37) % view.width, (i * 61) % view.height]);
      const ask = new Float32Array(pixels.flatMap(([x, y]) => [x + 0.5 - view.width / 2, y + 0.5 - view.height / 2, 0, 0]));
      const told = runNative(code(`@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
        let spot = sky_spot(0u, ask[id.x].xy, vec3f(0.0));
        told[id.x] = vec4f(f32(spot.slot), spot.at, 0.0);
      }`), [rows, ask, new Float32Array(4 * pixels.length)], pixels.length);
      const bySlot = new Map(tiles.all.map(kept => [kept.slot, kept.tile])), across = 2 ** level;
      let most = 0;
      pixels.forEach(([px, py], i) => {
        const tile = bySlot.get(told[4 * i]!)!, { right, down, forward } = tileView(tile), direction = directionIn(view, px, py);
        const ahead = direction.reduce((sum, d, k) => sum + d * forward[k]!, 0), lie = placeOf(add(scale(direction, 1 / ahead), NONE));
        expect(right.length + down.length).toBe(6);
        most = Math.max(most, Math.abs(lie.u * across * TILE_TEXELS - TILE_TEXELS * tile.x + EDGE_TEXELS - told[4 * i + 1]!), Math.abs(lie.v * across * TILE_TEXELS - TILE_TEXELS * tile.y + EDGE_TEXELS - told[4 * i + 2]!));
      });
      expect(most).toBeLessThan(0.1);
    }
  });
  it('finds the coarsest tiles in their own room and every other in the room that came later', () => {
    const slots = [0, 5, 6, 7, 165, 166, 1023], told = runNative(code(`@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      told[id.x] = vec4f(f32(sky_tile_at(vec4u(100u, 90000u, 7000000u, 160u), u32(ask[id.x].x))), 0.0, 0.0, 0.0);
    }`), [new Float32Array(4), new Float32Array(slots.flatMap(slot => [slot, 0, 0, 0])), new Float32Array(4 * slots.length)], slots.length);
    expect(slots.map((_, i) => told[4 * i])).toEqual(slots.map(slot => slot < COARSE_SLOTS ? 100 + slot * ROWS_A_TILE : slot < 166 ? 90000 + (slot - COARSE_SLOTS) * ROWS_A_TILE : 7000000 + (slot - 166) * ROWS_A_TILE));
  });
  it('keeps light and what passes to a part in two hundred and fifty six of a step of eight bits', () => {
    const given = Array.from({ length: 300 }, (_, i) => [10 ** (-30 + i / 5), 0.3 * 10 ** (-30 + i / 5), Math.exp(-i / 40), 1 / (1 + i)]).flat();
    const told = runNative(code(`@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      let a = ask[id.x];
      let out = sky_unpack(sky_pack(SkyTexel(vec3f(a.xy, a.x), vec3f(a.z), a.w, 1.0)));
      told[id.x] = vec4f(out.light.x / a.x, out.light.y / a.y, out.passes.x - a.z, out.glowNear / a.w);
    }`), [new Float32Array(4), new Float32Array(given), new Float32Array(1200)], 300);
    for (let i = 0; i < 300; i++) {
      expect(told[4 * i]).toBeCloseTo(1, 4);
      expect(told[4 * i + 1]).toBeCloseTo(1, 3);
      expect(Math.abs(told[4 * i + 2]!)).toBeLessThan(1 / 256);
      expect(told[4 * i + 3]).toBeCloseTo(1, 2);
    }
  });
});
