// Contact shadows (surface/touch.wgsl) against many rays: stems, pebbles and a wall with a ledge on level ground, seen from an eye 1.6 m up, near by, at 12 m and at 60 m. The sun view is laid here as the engine has it,
// texel for texel; the shader's own text runs in the wgsl_reflect interpreter on the picture's distances.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import touchWgsl from '../../../src/engine/surface/touch.wgsl?raw';
import { SQUARES, TEXELS, sunAxes } from '../../../src/engine/light/view';

type V = readonly [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a: V, b: V, t = 1): V => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t], unit = (a: V): V => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
interface Hit { t: number; n: V }
type Thing = (o: V, d: V) => Hit | null;
const ball = (c: V, r: number): Thing => (o, d) => { const p = add(o, c, -1), b = dot(p, d), q = b * b - dot(p, p) + r * r; if (q < 0) return null; const t = -b - Math.sqrt(q); return t > 1e-5 ? { t, n: unit(add(p, d, t)) } : null; };
const stem = (x: number, y: number, r: number, h: number): Thing => (o, d) => { const px = o[0] - x, py = o[1] - y, a = d[0] ** 2 + d[1] ** 2, b = px * d[0] + py * d[1], q = b * b - a * (px * px + py * py - r * r); if (q < 0 || a < 1e-12) return null; const t = (-b - Math.sqrt(q)) / a, z = o[2] + d[2] * t; return t > 1e-5 && z > 0 && z < h ? { t, n: unit([px + d[0] * t, py + d[1] * t, 0]) } : null; };
const box = (lo: V, hi: V): Thing => (o, d) => { let a = 1e-5, b = Infinity, k = -1; for (let i = 0; i < 3; i++) { const u = (lo[i]! - o[i]!) / (d[i]! || 1e-12), v = (hi[i]! - o[i]!) / (d[i]! || 1e-12); if (Math.min(u, v) > a) { a = Math.min(u, v); k = i; } b = Math.min(b, Math.max(u, v)); } return k < 0 || a >= b ? null : { t: a, n: [0, 1, 2].map(i => i === k ? -Math.sign(d[i]!) : 0) as unknown as V }; };
const first = (all: Thing[], o: V, d: V): Hit | null => all.reduce<Hit | null>((m, x) => { const h = x(o, d); return h && (!m || h.t < m.t) ? h : m; }, null);
let state = 3; const random = () => (state = (state * 48271) % 2147483647) / 2147483647;

const W = 96, H = 64;
/** `off`: m to what is looked at; `size`: of the things, so that they stay some pixels wide. */
function scene(kind: string, off: number, size: number): Thing[] {
  const at = () => [off + (random() - .5) * 60 * size, (random() - .5) * 60 * size] as const;
  if (kind === 'stems') return Array.from({ length: 14 }, () => stem(...at(), size * (.5 + random()), size * (12 + 25 * random())));
  if (kind === 'pebbles') return Array.from({ length: 40 }, () => { const r = size * (1 + 3 * random()), [x, y] = at(); return ball([x, y, r * .3], r); });
  return [box([off + 6 * size, -200 * size, 0], [off + 60 * size, 200 * size, 90 * size]), box([off + 2 * size, -200 * size, 12 * size], [off + 60 * size, 200 * size, 14 * size])];
}
function look(kind: string, off: number, focal: number, size: number, sunDeg: number, round: number) {
  state = 3; const things = scene(kind, off, size), all: Thing[] = [...things, (o, d) => d[2] < 0 ? { t: -o[2] / d[2], n: [0, 0, 1] } : null], e = sunDeg * Math.PI / 180, a = round * Math.PI / 180, sun: V = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], eye: V = [0, 0, 1.6];
  const fwd = unit([off, 0, (kind === 'wall' ? 8 * size : 0) - 1.6]), right = unit(cross(fwd, [0, 0, 1])), down = cross(fwd, right), back: V = [-fwd[0], -fwd[1], -fwd[2]], axes = sunAxes(sun), square = SQUARES.findIndex(w => off * 1.1 < .48 * w), texel = SQUARES[square]! / TEXELS;
  const seen = new Map<string, number>(), depth = (i: number, j: number) => { const k = `${i},${j}`; let v = seen.get(k); if (v === undefined) { const h = first(things, add(add(add([0, 0, 0], axes.x, (i + .5) * texel), axes.y, (j + .5) * texel), sun, 2000), [-sun[0], -sun[1], -sun[2]]); seen.set(k, v = h ? 2000 - h.t : -1e9); } return v; };
  /** view_share without the search for wide blurs. */
  const view = (p: V, n: V) => { const up = dot(n, sun), q = add(p, n, texel * (.7 + 1.5 * Math.sqrt(Math.max(1 - up * up, 0)))), x = dot(q, axes.x) / texel, y = dot(q, axes.y) / texel, z = dot(q, sun); let s = 0; for (let i = 0; i < 10; i++) { const g = 2.39996323 * i + .6, r = .75 * Math.sqrt((i + .5) / 10), u = x + r * Math.cos(g) - .5, v = y + r * Math.sin(g) - .5, iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv; for (const [k, l, w] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]] as const) s += w * +(z >= depth(iu + k, iv + l)) / 10; } return s; };
  const dist = new Float32Array(W * H), was = new Float32Array(W * H).fill(-1), truth = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = unit(add(add(fwd, right, (x + .5 - W / 2) / focal), down, (y + .5 - H / 2) / focal)), h = first(all, eye, d); if (!h || h.t > 1300) continue;
    const i = y * W + x, p = add(add(eye, d, h.t), h.n, 1e-4 * off); dist[i] = h.t / 1e3; if (dot(h.n, sun) <= .02) continue;
    was[i] = view(p, h.n); for (let k = 0; k < 8; k++) { const g = 2.4 * k, r = .0047 * Math.sqrt((k + .5) / 8); truth[i]! += +!first(things, p, unit(add(add(sun, axes.x, r * Math.cos(g)), axes.y, r * Math.sin(g)))) / 8; }
  }
  const on = (v: V) => [dot(v, right), dot(v, down), dot(v, back)].map(q => q.toFixed(7)).join(', '), out = new Float32Array(W * H), text = touchWgsl.slice(touchWgsl.indexOf('const TOUCH_STEPS'), touchWgsl.indexOf('// The sun\'s part of a pixel in each band')).replace(/textureLoad\(joined_dist, (.*), 0\)\.x/, 'near_by($1)');
  new WgslExec(new WgslParser().parse(`struct Eye { size: vec2f, focal: f32 }
struct SunView { x: vec3f, y: vec3f, z: vec3f, squares: array<vec4f, 3> }
const SUN_TEXELS = 1024.0;
var<private> eye: Eye;
var<private> sun_view: SunView;
@group(0) @binding(0) var<storage, read> dist: array<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
fn near_by(q: vec2i) -> f32 { return dist[u32(q.y) * ${W}u + u32(q.x)]; }
${text}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  eye.size = vec2f(${W}.0, ${H}.0); eye.focal = ${focal.toFixed(1)};
  sun_view.x = vec3f(${on(axes.x)}); sun_view.y = vec3f(${on(axes.y)}); sun_view.z = vec3f(${on(sun)});
  sun_view.squares[0] = vec4f(0.0, 0.0, 0.0, ${square === 0 ? '16.0' : '0.0'}); sun_view.squares[1] = vec4f(0.0, 0.0, 0.0, ${square < 2 ? '128.0' : '0.0'}); sun_view.squares[2] = vec4f(0.0, 0.0, 0.0, 1024.0);
  let at = vec2i(id.xy); let i = id.y * ${W}u + id.x; out[i] = 1.0; if (dist[i] <= 0.0) { return; }
  let p = touch_place(at); let up = dot(touch_normal(at, p), sun_view.z);
  if (up > 0.02) { out[i] = touch_share(p, sun_view.z, touch_reach(p, up), at); }
}`)).dispatchWorkgroups('main', [W, H, 1], { 0: { 0: dist, 1: out } });
  let n = 0, before = 0, now = 0, lost = 0, dark = 0, wrong = 0;
  for (let i = 0; i < W * H; i++) if (was[i]! >= 0) { n++; const t = truth[i]!, a = was[i]!, b = a * out[i]!; before += Math.abs(a - t); now += Math.abs(b - t); if (t < .1) { dark++; if (b > .5) lost++; } if (t > .9 && b < .5 && a > .5) wrong++; }
  return { before: before / n, now: now / n, dark: dark / n, lost: lost / Math.max(dark, 1), wrong: wrong / n };
}

describe('contact shadows', () => {
  for (const kind of ['stems', 'pebbles', 'wall']) it(`${kind}: nearer to many rays than the sun view alone, near by and far`, () => {
    let before = 0, now = 0, wrong = 0, worst = -1; const rows: string[] = [];
    // Things of 4 mm, 2 cm and 12 cm: smaller than a texel of the square that serves there.
    for (const [off, focal, size] of [[2.5, 700, .004], [12, 900, .015], [60, 1100, .08]] as const) for (const [high, round] of [[18, 100], [40, 60], [30, 200]] as const) {
      const r = look(kind, off, focal, size, high, round); before += r.before; now += r.now; wrong = Math.max(wrong, r.wrong); worst = Math.max(worst, r.now - r.before);
      rows.push(`${off} m, sun ${high} high ${round} round: error before ${r.before.toFixed(3)}, now ${r.now.toFixed(3)}; in shade ${(100 * r.dark).toFixed(0)} %, of that still lit ${(100 * r.lost).toFixed(0)} %; dark by mistake ${(100 * r.wrong).toFixed(1)} %`);
    }
    console.log(kind + '\n' + rows.join('\n'));
    // Stems a pixel wide are the hardest: the picture hardly holds them. A wrong contact shadow is worse than none: no single view may lose by it.
    expect(now).toBeLessThan((kind === 'stems' ? .9 : .7) * before); expect(wrong).toBeLessThan(.015); expect(worst).toBeLessThan(.002);
  }, 300000);
});
