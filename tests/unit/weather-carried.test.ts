import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import picture from '../../src/weather/march/picture.wgsl?raw';
import { CARRIED } from '../../src/weather/layer';
import { pictureWords, type V3 } from '../../src/weather/march/sky';

const R = 6371, W = 48, H = 30, cut = picture.slice(picture.indexOf('struct Picture'), picture.indexOf('// The sixteen rays of a pixel')), shot = picture.slice(picture.indexOf('  let size = vec2u('), picture.indexOf('  let nth = turn')), rest = picture.slice(picture.indexOf('  if (thin) { for'), picture.indexOf('\n}', picture.indexOf('  if (thin) { for')));
/** The shader's own carrying on, with a made ray in place of the march: `asked` holds the light and the place that a ray through each pixel would find. The interpreter keeps private values from one call to the next, which no chip does. */
const program = () => new WgslExec(new WgslParser().parse(`${cut.replace(/@group\(0\) @binding\((8|9|10)\)[^\n]*\n/g, '').replace('@group(0) @binding(7) var<uniform> pic', '@group(0) @binding(0) var<storage, read> pic').replace(/fn in_three[\s\S]*?\n}\n/, '').replace(/\/\/ Light of the whole sky[^\n]*\nfn skyfall[^\n]*\n/, '')
    .replace(/textureLoad\(before, at, (\w+), 0\)/g, 'old[at.y * 48u + at.x][$1]').replace(/textureStore\(sheet, [^;]*;/, 'if (k < 2u) { out[2u * (at.y * 48u + at.x) + k] = v[k]; }')}
@group(0) @binding(1) var<storage, read> old: array<array<vec4f, 5>>; @group(0) @binding(2) var<storage, read> asked: array<vec4f>; @group(0) @binding(3) var<storage, read_write> out: array<vec4f>;
fn crosses(o: vec3f, d: vec3f, z: f32, far: bool) -> f32 { return -1.0; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
${shot}
  let a = asked[at.y * 48u + at.x]; let o = vec3f(0.0); for (var k = 0u; k < 5u; k++) { own[k] = vec4f(0.0); } own[0] = vec4f(a.x, a.x, a.x, 0.5); own[1] = vec4f(0.0, 0.0, 0.0, a.y); keep(at, true, 0.0);
${rest}
}`.replace(/old\[at\.y \* 48u \+ at\.x\]\[1u\]/g, 'old[at.y * 48u + at.x][1]')));
it('a moving view keeps what stands and loses its grain', () => {
  const exec = program(), shares = [0, 1, 2].map(() => Array.from({ length: 10 }, () => 0.1)); let seed = 5; const any = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // The eye flies along the wall and to it, 120 m a picture; east is right, up is up. The wall stands north.
  const eyeOf = (k: number) => ({ at: [1e-6 + 0.12 * k / R, 0, 1] as V3, altKm: 4, axes: [[1, 0, 0], [0, 0, -1], [0, -1, 0]] as [V3, V3, V3] }); let old = new Float32Array(W * H * 20), eye = eyeOf(0); const err: number[] = [], raw: number[] = [];
  const truth = (k: number, x: number, y: number) => { const f = 40, u = (x + 0.5 - W / 2) / f, v = -(y + 0.5 - H / 2) / f, l = Math.hypot(u, v, 1), px = 0.12 * k + 8 * u, pz = 4 + 8 * v; return pz > 6 ? { light: 0.2, place: 0 } : { light: 0.5 + 0.25 * Math.sin(1.3 * px) * Math.cos(1.1 * pz), place: 8 * l }; };
  for (let k = 0; k < 40; k++) {
    const now = eyeOf(k), asked = new Float32Array(W * H * 4), out = new Float32Array(W * H * 8), want: number[] = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = truth(k, x, y), i = y * W + x; asked[4 * i] = t.light * (1 + (t.place ? 0.6 : 0) * (any() - 0.5)); asked[4 * i + 1] = t.place; want.push(t.light); }
    const words = new Float32Array(pictureWords({ ...now, focalPx: 40, width: W, height: H, held: 0, nth: k % 16, thin: true, x: 0, y: 0, ends: false, shares, ...(k ? { was: { ...eye, share: 1 / Math.min(k + 1, CARRIED), radiusKm: R } } : {}) }));
    exec.dispatchWorkgroups('main', [W / 2, H / 2, 1], { 0: { 0: words, 1: old, 2: asked, 3: out } }); let e = 0, r = 0, n = 0; const next = new Float32Array(W * H * 20);
    for (let i = 0; i < W * H; i++) { next[20 * i] = out[8 * i]!; next[20 * i + 7] = out[8 * i + 7]!; const x = i % W, y = Math.floor(i / W); if (x > 2 && x < W - 6 && y > 2 && asked[4 * i + 1]! > 0) { e += (out[8 * i]! - want[i]!) ** 2; r += (asked[4 * i]! - want[i]!) ** 2; n++; if (k > 8) { expect(out[8 * i + 7]! / asked[4 * i + 1]!).toBeGreaterThan(0.93); expect(out[8 * i + 7]! / asked[4 * i + 1]!).toBeLessThan(1.07); } } }
    err.push(Math.sqrt(e / n)); raw.push(Math.sqrt(r / n)); old = next; eye = now;
  }
  if (process.env.SHOW) console.log('CARRIED grain by picture', err.map(x => x.toFixed(3)).join(' '), '; of single rays', raw.at(-1)!.toFixed(3));
  for (const e of err.slice(20)) expect(e).toBeLessThan(0.45 * raw[0]!);
}, 120000);
it('what was out of the picture, or behind the eye, begins anew', () => {
  const exec = program(), shares = [0, 1, 2].map(() => Array.from({ length: 10 }, () => 0.1)), now = { at: [1e-6, 0, 1] as V3, altKm: 4, axes: [[1, 0, 0], [0, 0, -1], [0, -1, 0]] as [V3, V3, V3] }, asked = new Float32Array(W * H * 4).map((_, i) => i % 4 === 0 ? 1 : i % 4 === 1 ? 8 : 0), old = new Float32Array(W * H * 20).fill(3);
  const share = (axes: [V3, V3, V3]) => { const out = new Float32Array(W * H * 8); exec.dispatchWorkgroups('main', [W, H, 1], { 0: { 0: new Float32Array(pictureWords({ ...now, focalPx: 40, width: W, height: H, held: 0, x: 0, y: 0, ends: false, shares, was: { ...now, axes, share: 0.2, radiusKm: R } })), 1: old, 2: asked, 3: out } }); return out.filter((_, i) => i % 8 === 0).map(x => (x - 3) / (1 - 3)); };
  // Turned by half the picture to the right: its left half was not seen. Looking back: nothing was. And what stood 3 km off is not what stands at 8.
  const a = 0.3, half = share([[Math.cos(a), Math.sin(a), 0], [0, 0, -1], [Math.sin(a), -Math.cos(a), 0]]); expect(half.every(x => x === 1)).toBe(true); expect(share([[-1, 0, 0], [0, 0, -1], [0, 1, 0]]).every(x => x === 1)).toBe(true);
  for (let i = 0; i < W * H; i++) old[20 * i + 7] = 8.3; const seen = share([[Math.cos(a), Math.sin(a), 0], [0, 0, -1], [Math.sin(a), -Math.cos(a), 0]]), part = seen.filter(x => x < 1).length / seen.length; expect(part).toBeGreaterThan(0.5); expect(part).toBeLessThan(0.85);
}, 60000);
