import { describe, expect, it } from 'vitest';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { composeUniformWords, type LiveRays, HISTORY_PIXEL_BYTES, packLightScene, type PixelRect, RADIANCE_PIXEL_BYTES, reprojectUniformWords, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { composeCode, reprojectCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { raySweeps, tileSpread, tilesUnder, type TileArea } from '../../../../../src/engine/render/picture/work-bounds';
import { able, drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const TILE = 16, WORDS = RADIANCE_PIXEL_BYTES / 4, TRACED = 2, width = 90, height = 69, focalPx = 90;
const STAR = { x: 41, y: 22 };

function opened({ star = false, ball = true, sky = true, radiusM = 9, dustPerM = [.03, .05, .08] as [number, number, number] } = {}) {
  const scene = new LightScene({ width, height, focalPx }, visibleBands, valueOf(channelsOf(visibleBands)));
  if (ball) scene.add({ kind: 'volume', address: 'ball', shape: { type: 'sphere', centreM: [2, -1, 40], radiusM }, emissionWm3Sr: [.2, .1, .05], extinctionPerM: dustPerM, scatteringWm3Sr: [0, 0, 0] });
  if (star) scene.add({ kind: 'point', address: 'star', centreM: [(STAR.x + .5 - width / 2) * 60 / focalPx, (STAR.y + .5 - height / 2) * 60 / focalPx, 60], radiusM: 0, irradianceWm2: [3, 2, 1] });
  if (sky) scene.add({ kind: 'far', address: 'sky', radianceWm2Sr: [.01, .02, .03] });
  const packed = valueOf(packLightScene(scene, undefined, 256 << 20, TILE)), { tileCount } = packed, whole = composeCode([], 'deep');
  const walk = (sparse: Float32Array, first: number, count: number, stride: number, live: LiveRays, phase = 0, round = 0, area?: TileArea, code = whole) => {
    const blocks = TILE / stride;
    return drawNative(code, [composeUniformWords(packed, first, count, stride, phase, live, round, 0, undefined, live === 'all' ? 1 : tileSpread(area ? area.wide * area.high : tileCount), area), packed.views, packed.tileData, packed.primitives,
      new Float32Array(16), packed.surfaceHits, sparse, packed.volumeStore], [count * blocks, blocks], 1, 6);
  };
  const filled = (sparse: Float32Array, stride: number) => drawNative(resolveCode(), [resolveUniformWords(width, height, stride, false, 0, height, 0, packed), sparse, new Float32Array(20),
    new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4), new Float32Array(sparse.length), new Uint32Array(1), packed.tileData], [width, height], 1, 4);
  return { walk, filled, tileCount, exact: () => filled(walk(empty(), 0, tileCount, 1, 'all'), 1) };
}

const empty = (): Float32Array => {
  const floats = new Float32Array(width * height * WORDS), words = new Uint32Array(floats.buffer);
  for (let i = 0; i < width * height; i++) { floats[WORDS * i + 3] = 1e38; words[WORDS * i + 11] = 65535 * 65536; }
  return floats;
};
const flags = (sparse: Float32Array) => new Uint32Array(sparse.buffer, sparse.byteOffset, sparse.length);
const traced = (sparse: Float32Array, x: number, y: number) => (flags(sparse)[WORDS * (y * width + x) + 11]! & TRACED) !== 0;
const history = (picture: Float32Array) => {
  const out = new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4), words = new Uint32Array(out.buffer);
  for (let i = 0; i < width * height; i++) { out.set(picture.subarray(WORDS * i, WORDS * i + 7), 8 * i); words[8 * i + 7] = 4; }
  return out;
};
const renew = (sparse: Float32Array, rects: readonly PixelRect[], shown = sparse) => {
  const code = reprojectCode(), still = [0, 0, 0] as const, none = new Float32Array(20), only = code.slice(0, code.indexOf('@compute')) + code.slice(code.lastIndexOf('@compute'));
  return drawNative(only, [reprojectUniformWords(width, height, false, false, focalPx, focalPx, 0, false, still, still, still, still, 0, height, rects), history(shown), none, none, sparse], [width, height], 1);
};

function farthestPx(sparse: Float32Array, stride: number) {
  let farthest = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let near = Infinity;
    for (let v = Math.max(0, y - stride); v <= Math.min(height - 1, y + stride); v++) for (let u = Math.max(0, x - stride); u <= Math.min(width - 1, x + stride); u++)
      if (traced(sparse, u, v)) near = Math.min(near, Math.max(Math.abs(u - x), Math.abs(v - y)));
    farthest = Math.max(farthest, near);
  }
  return farthest;
}
const green = (picture: Float32Array) => Float32Array.from({ length: width * height }, (_, i) => picture[WORDS * i + 1]!);

describe.runIf(able)('a picture that grows finer in steps', () => {
  it('gives every pixel light from a ray no further than the step is wide, and in the end the picture of one ray a pixel', () => {
    const { walk, filled, tileCount, exact } = opened({ star: true }), half = Math.floor(tileCount / 2);
    let sparse = empty();
    for (const [phase, { stride, rays }] of raySweeps(tileCount, TILE, 4, () => 64).entries()) {
      for (const [first, count] of [[0, half], [half, tileCount - half]] as const) {
        sparse = walk(sparse, first, count, stride, rays, phase);
        if (phase === 0 && first === 0) continue;
        expect(green(filled(sparse, Math.max(4, stride))).filter(light => !(light > 0)).length, `step ${stride}, from tile ${first}`).toBe(0);
      }
      expect(farthestPx(sparse, stride), `step ${stride}`).toBeLessThan(stride);
    }
    expect(green(filled(sparse, 1))).toEqual(green(exact()));
  });

  it('shows a star in its own pixel alone at every step, as bright as in the end but for the dust before it', () => {
    const lit = opened({ star: true }), dark = opened(), at = STAR.y * width + STAR.x, whole = green(lit.exact())[at]!;
    let sparse = empty(), without = empty();
    for (const [phase, { stride, rays }] of raySweeps(lit.tileCount, TILE, 4, () => 64).entries()) {
      sparse = lit.walk(sparse, 0, lit.tileCount, stride, rays, phase);
      without = dark.walk(without, 0, lit.tileCount, stride, rays, phase);
      const a = green(lit.filled(sparse, Math.max(4, stride))), b = green(dark.filled(without, Math.max(4, stride)));
      const spread = a.reduce((most, light, i) => i === at ? most : Math.max(most, Math.abs(light - b[i]!)), 0);
      expect(spread, `sweep ${phase}, ${stride} px`).toBe(0);
      if (stride <= 4) expect(Math.abs(a[at]! / whole - 1), `sweep ${phase}, ${stride} px`).toBeLessThan(.1);
      else expect(Math.abs(Math.log2(a[at]! / whole)), `sweep ${phase}, ${stride} px`).toBeLessThan(1);
    }
  });

  it('gives the light of a star behind dust to a hundredth, from a clear sky to a millionth', () => {
    for (const depth of [0, .1, 1, 5, 12]) {
      const { walk, filled, tileCount } = opened({ star: true, dustPerM: [depth / 18, depth / 18, depth / 18] }), without = opened({ dustPerM: [depth / 18, depth / 18, depth / 18] });
      const at = STAR.y * width + STAR.x, sparse = walk(empty(), 0, tileCount, 1, 'all'), seen = green(filled(sparse, 1))[at]! - green(without.exact())[at]!;
      const points = 2 / (1 / focalPx ** 2), x = (STAR.x + .5 - width / 2) / focalPx, y = (STAR.y + .5 - height / 2) / focalPx, l = Math.hypot(x, y, 1), b = (2 * x - y + 40) / l, chord = 2 * Math.sqrt(Math.max(0, 81 - (4 + 1 + 1600 - b * b)));
      expect(seen / (points * l ** 3 * Math.exp(-depth * chord / 18)), `depth ${depth}`).toBeGreaterThan(depth < 6 ? .99 : .9);
      expect(seen / (points * l ** 3 * Math.exp(-depth * chord / 18)), `depth ${depth}`).toBeLessThan(depth < 6 ? 1.01 : 1.1);
    }
  });

  it('asks again only for the rays where matter has come, and shows the old light there until they are walked', () => {
    const before = opened({ ball: false }), after = opened(), rect: PixelRect = [22, 8, 76, 60];
    const old = before.walk(empty(), 0, before.tileCount, 1, 'all'), wanting = renew(old, [rect]);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) expect(traced(wanting, x, y)).toBe(!(x >= rect[0] && y >= rect[1] && x < rect[2] && y < rect[3]));
    for (let i = 0; i < wanting.length; i++) if (i % WORDS < 7) expect(wanting[i]).toBe(old[i]);
    let sparse = wanting;
    for (const [phase, { stride, rays }] of raySweeps(after.tileCount, TILE, 4, () => 64).entries()) sparse = after.walk(sparse, 0, after.tileCount, stride, rays, phase);
    expect(green(after.filled(sparse, 1))).toEqual(green(after.exact()));
  });

  it('keeps the whole picture that was shown when new matter comes before the first rays are finer', () => {
    const { walk, filled, tileCount } = opened(), first = walk(empty(), 0, tileCount, 16, 'missing'), shown = filled(first, 16);
    expect(green(filled(renew(first, [[0, 0, width, height]], shown), 16))).toEqual(green(shown));
  });

  it('fills a dark frame with the light that has come from its first rays on', () => {
    for (const sky of [false, true]) {
      const before = opened({ ball: false, sky }), after = opened({ radiusM: 39, sky });
      let sparse = renew(before.walk(empty(), 0, before.tileCount, 1, 'all'), [[0, 0, width, height]]);
      for (const [phase, { stride, rays }] of raySweeps(after.tileCount, TILE, 4, () => 64).entries()) {
        sparse = after.walk(sparse, 0, after.tileCount, stride, rays, phase);
        const shown = green(after.filled(sparse, Math.max(4, stride))), whole = green(after.exact());
        expect(shown.reduce((most, light, i) => Math.max(most, Math.abs(Math.log2(light / whole[i]!))), 0), `sweep ${phase}, sky ${sky}`).toBeLessThan(1);
      }
    }
  });

  it('walks only the tiles under the place where matter has come, each once', () => {
    const { walk } = opened(), rect: PixelRect = [22, 8, 76, 40], area = tilesUnder([rect], TILE), tiles = area.wide * area.high;
    expect(area).toEqual({ left: 1, top: 0, wide: 4, high: 3 });
    const sparse = walk(empty(), 0, tiles, 16, 'missing', 0, 0, area);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const under = x >= 16 && x < 80 && y < 48;
      expect(traced(sparse, x, y), `${x}, ${y}`).toBe(under && x % 16 === 4 && y % 16 === 4);
    }
  });

  it('lets each pixel keep its own count of rounds, and count its first ray unless that was a wide one', () => {
    const { walk, tileCount } = opened(), rounds = (sparse: Float32Array, at: number) => flags(sparse)[WORDS * at + 7]! >> 16 & 255, rect: PixelRect = [32, 16, 48, 32];
    let sparse = walk(empty(), 0, tileCount, 1, 'all');
    for (let phase = 0; phase < 32; phase++) sparse = walk(sparse, 0, tileCount, 4, 'next', phase % 16, 1);
    sparse = renew(sparse, [rect]);
    for (let phase = 0; phase < 16; phase++) sparse = walk(sparse, 0, 1, 4, 'next', phase, 0, tilesUnder([rect], TILE));
    for (let phase = 0; phase < 16; phase++) sparse = walk(sparse, 0, tileCount, 4, 'next', phase, 2);
    expect([rounds(sparse, 20 * width + 40), rounds(sparse, 20 * width + 41), rounds(sparse, 20 * width + 20)]).toEqual([1, 2, 4]);
  });

  it('keeps no ray that is infinite or no number, says where it was, and asks for it again after the others of its block', () => {
    const { walk, filled, tileCount, exact } = opened(), at = 21 * width + 33, block = [0, 1, 2, 3].flatMap(y => [0, 1, 2, 3].map(x => (20 + y) * width + 32 + x));
    const spoilt = (bits: string) => composeCode([], 'deep').replace('  if (pic_unsound(rad)', `  if (px == 33u && py == 21u) { rad.y = bitcast<f32>(${bits}); }\n  if (pic_unsound(rad)`);
    for (const bits of ['0x7fc00000u', '0x7f800000u', '0xff800000u']) {
      const code = spoilt(bits), had: number[] = [];
      expect(code).toContain(bits);
      let sparse = walk(empty(), 0, tileCount, 4, 'missing', 0, 0, undefined, code);
      for (let phase = 0; phase < 15; phase++) {
        sparse = walk(sparse, 0, tileCount, 4, 'next', phase, 0, undefined, code);
        had.push(block.filter(i => flags(sparse)[WORDS * i + 11]! & TRACED).length);
      }
      expect(had.at(-1), 'the others of its block').toBe(15);
      expect(flags(sparse)[WORDS * at + 11]! & (TRACED | 32768)).toBe(32768);
      expect(sparse.every((x, i) => i % WORDS > 6 || Number.isFinite(x))).toBe(true);
      expect(green(filled(sparse, 4)).every(light => light > 0 && light < 1e30)).toBe(true);
      const mended = walk(sparse, 0, tileCount, 4, 'next', 15);
      expect(flags(mended)[WORDS * at + 11]! & (TRACED | 32768)).toBe(TRACED);
      expect(green(filled(mended, 1))).toEqual(green(exact()));
      const late = walk(mended, 0, tileCount, 1, 'next', 0, 1, undefined, code);
      expect(green(late)[at], 'a ray of a later round that is none leaves the mean as it was').toBe(green(mended)[at]);
      expect(flags(late)[WORDS * at + 11]! & (TRACED | 32768)).toBe(TRACED | 32768);
    }
  });

  it('keeps the mean of a wide place in no pixel once a finer lattice or a round has come over it', () => {
    const { walk, tileCount } = opened(), wide = (sparse: Float32Array) => Math.max(...Array.from({ length: width * height }, (_, i) => flags(sparse)[WORDS * i + 11]! & TRACED ? sparse[WORDS * i]! : 0));
    const code = composeCode([], 'deep').replace('  if (pic_unsound(rad)', '  rad = vec3f(pic_ray_px);\n  if (pic_unsound(rad)'), go = (sparse: Float32Array, stride: number, live: LiveRays, phase = 0, round = 0) => walk(sparse, 0, tileCount, stride, live, phase, round, undefined, code);
    let sparse = go(go(empty(), 16, 'missing'), 8, 'missing');
    expect(wide(sparse)).toBe(8);
    sparse = go(sparse, 4, 'missing');
    for (let phase = 0; phase < 15; phase++) sparse = go(sparse, 4, 'next', phase);
    expect(wide(sparse)).toBe(2);
    for (let phase = 0; phase < 16; phase++) sparse = go(sparse, 4, 'next', phase, 1);
    expect(wide(sparse)).toBe(1);
  });

  it('takes nothing of the old light into a pixel that new matter has come to between two rounds', () => {
    const before = opened({ ball: false }), after = opened(), rect: PixelRect = [22, 8, 76, 60];
    let sparse = before.walk(empty(), 0, before.tileCount, 1, 'all');
    for (let phase = 0; phase < 32; phase++) sparse = before.walk(sparse, 0, before.tileCount, 4, 'next', phase % 16, 1 + (phase >> 4));
    sparse = renew(sparse, [rect]);
    for (let phase = 0; phase < 16; phase++) sparse = after.walk(sparse, 0, after.tileCount, 4, 'next', phase, 3);
    let fresh = after.walk(empty(), 0, after.tileCount, 4, 'next', 0, 3);
    for (let phase = 1; phase < 16; phase++) fresh = after.walk(fresh, 0, after.tileCount, 4, 'next', phase, 3);
    const a = green(sparse), b = green(fresh);
    for (let y = rect[1]; y < rect[3]; y++) for (let x = rect[0]; x < rect[2]; x++) expect(Math.abs(a[y * width + x]! / b[y * width + x]! - 1), `${x}, ${y}`).toBeLessThan(1e-6);
  });

  it('keeps the sum of light over the rounds', () => {
    const { walk, filled, tileCount, exact } = opened({ star: true });
    let sparse = walk(empty(), 0, tileCount, 1, 'all');
    for (let round = 1; round < 4; round++) for (let phase = 0; phase < 16; phase++) sparse = walk(sparse, 0, tileCount, 4, 'next', phase, round);
    const sum = (picture: Float32Array) => green(picture).reduce((all, light) => all + light, 0);
    expect(Math.abs(sum(filled(sparse, 1)) / sum(exact()) - 1)).toBeLessThan(1e-3);
  });
});
