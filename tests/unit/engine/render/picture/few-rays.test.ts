import { describe, expect, it } from 'vitest';
import { HISTORY_PIXEL_BYTES } from '../../../../../src/engine/render/picture/pack';
import { tileSpread } from '../../../../../src/engine/render/picture/work-bounds';
import { able } from '../../../helpers/native';
import { resolvedFromAfar } from './pulled';

const W = 640, H = 384, STRIDE = 16, TILE = 16, FIRST = 4, WORDS = 12, TRACED = 2, HISTORY = 4, across = W / TILE, tiles = across * H / TILE, spread = tileSpread(tiles, across);
type Field = (x: number, y: number) => number;
const clouds: Field = (x, y) => 1 + .25 * Math.sin(x / 110) * Math.cos(y / 90);

function seen(had: (tile: number) => boolean, field: Field, { depthM = () => 1e6, sea = () => false }: { readonly depthM?: Field; readonly sea?: (x: number, y: number) => boolean } = {}) {
  const rays = new Float32Array(W * H * WORDS), flags = new Uint32Array(rays.buffer), hits = new Float32Array(W * H * 20), marks = new Uint32Array(hits.buffer);
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = Math.floor(i / W), far = depthM(x, y), ray = x % TILE === FIRST && y % TILE === FIRST && had(Math.floor(y / TILE) * across + Math.floor(x / TILE)), light = ray ? field(x, y) : 0;
    hits.set([far, 0, 0, Math.floor(far / 1e6), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, sea(x, y) ? -7 : 0], 20 * i);
    marks[20 * i + 7] = 2;
    rays.set([light, light, light, far, ray ? .5 : 1, ray ? .5 : 1, ray ? .5 : 1], WORDS * i);
    if (ray) flags[WORDS * i + 11] = TRACED | HISTORY;
  }
  const out = resolvedFromAfar([W, H, STRIDE], [], rays, hits, new Float32Array(W * H * HISTORY_PIXEL_BYTES / 4), new Uint32Array(W * H));
  return Float32Array.from({ length: W * H }, (_, i) => out[WORDS * i]!);
}
const steepest = (light: Float32Array, from = 0) => {
  let most = 0;
  for (let y = from; y < H - from; y++) for (let x = from + 1; x < W - from; x++) most = Math.max(most, Math.abs(light[y * W + x]! - light[y * W + x - 1]!), y > from ? Math.abs(light[y * W + x]! - light[(y - 1) * W + x]!) : 0);
  return most;
};
const own = steepest(Float32Array.from({ length: W * H }, (_, i) => clouds(i % W, Math.floor(i / W))));

// source: MEASURED, the descent over the sea on the chip (2 January 2027): each ray lay as a flat disc 37 px wide with a hard edge, cut straight where a tile of ground ended
describe.runIf(able)('a smooth sky of clouds over ground, seen by few rays', () => {
  it('comes within a few hundredths from one ray in 64 by 64 pixels, with no step that the sky does not have', () => {
    const light = seen(tile => tile % across % 4 === 1 && Math.floor(tile / across) % 4 === 1, clouds);
    let sum = 0, n = 0;
    for (let y = 64; y < H - 64; y++) for (let x = 64; x < W - 64; x++) { sum += (light[y * W + x]! / clouds(x, y) - 1) ** 2; n++; }
    expect(Math.sqrt(sum / n)).toBeLessThan(.04);
    expect(steepest(light) / own).toBeLessThan(3);
  });
  it.each([15, 60, 240, 600, 900])('has no edge anywhere when %i of 960 tiles have come, in the order of the page', had => {
    const came = new Set(Array.from({ length: had }, (_, i) => i * spread % tiles));
    // a field of one brightness: every step is of the fill's own making, and a pixel without a ray near may be darker but not at once
    expect(steepest(seen(tile => came.has(tile), () => 1))).toBeLessThan(.05);
  });
  // source: resolve.wgsl, a ray on ground of another distance is no kin once a lattice of rays lies close, so beside the edge a mean leans to its own side. Reckoned over every place of a pixel and every ray that can be missing across the edge, with res_spline, LATTICE_SPARSE and pull_soft, by 1.78 px at the most;
  // and the two means, each as wide as a spline over rays 16 px apart (variance 1/4 of a step squared, Unser 1999), round a curved sky off by half its curvature times that
  const LEANS_PX = 1.79, curves = .25 * (1 / 110 ** 2 + 1 / 90 ** 2), DIFFERS = LEANS_PX * .25 / 110 + .5 * curves * 16 ** 2 / 4;
  // source: IEC 61966-2-1, sRGB: near white one step of eight bits is 2.4 / 255 of the light, and a smaller one shows no edge
  const SEEN = 2.4 / 255;
  it.each([240, 480, 720, 960])('has no edge where one tile of ground ends before another, when %i of 960 tiles have come', had => {
    const came = new Set(Array.from({ length: had }, (_, i) => i * spread % tiles)), has = (tile: number) => came.has(tile), cut = seen(has, clouds, { depthM: x => x < 300 ? 1e6 : 2e6 });
    expect(steepest(cut)).toBeLessThan(SEEN);
    if (had < tiles) return;
    const whole = seen(has, clouds);
    expect(cut.reduce((most, light, i) => Math.max(most, Math.abs(light - whole[i]!)), 0)).toBeLessThan(DIFFERS);
  });
});
