// Light of a lamp that walls send on (src/engine/light/lamp-lands.wgsl and `item_back` in surface/item-light.wgsl) against many rays: a room with a table and a cupboard, and a dark room beside it, joined by a
// door. The shaders' own text runs in the wgsl_reflect interpreter; the lamp's picture is the room itself, looked at through its texels. No graphics chip has run it.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import struct from '../../../src/engine/light/view-struct.wgsl?raw';
import lampView from '../../../src/engine/light/lamp-view.wgsl?raw';
import landsWgsl from '../../../src/engine/light/lamp-lands.wgsl?raw';
import itemWgsl from '../../../src/engine/surface/item-light.wgsl?raw';
import { LAMP_BACKS, LAMP_BACK_BYTES, lampWords, lookAxes, type LampView } from '../../../src/engine/light/lamp-view';

type V = readonly [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a: V, b: V, t = 1): V => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
/** Floor, roof, four walls, the wall between with its door, a table's top, a cupboard. m, z up. */
const BOXES: readonly (readonly [V, V])[] = [[[-.2, -.2, -.2], [9.2, 4.2, 0]], [[-.2, -.2, 2.6], [9.2, 4.2, 2.8]], [[-.2, -.2, 0], [0, 4.2, 2.6]], [[9, -.2, 0], [9.2, 4.2, 2.6]], [[0, -.2, 0], [9, 0, 2.6]], [[0, 4, 0], [9, 4.2, 2.6]],
  [[5, 0, 0], [5.15, .5, 2.6]], [[5, 1.4, 0], [5.15, 4, 2.6]], [[5, .5, 2], [5.15, 1.4, 2.6]], [[1.2, 1.4, .7], [2.8, 2.4, .75]], [[3.8, 2.8, 0], [4.6, 3.8, 1.8]]];
const LAMP: V = [2.3, 2, 2.2], GIVES = .45;
function hit(o: V, d: V): { t: number; n: V } {
  let t = 1e9, n: V = [0, 0, 1];
  for (const [lo, hi] of BOXES) { let a = -1e9, b = 1e9, k = 0; for (let i = 0; i < 3; i++) { const q = 1 / (d[i]! || 1e-12), u = (lo[i]! - o[i]!) * q, v = (hi[i]! - o[i]!) * q; if (Math.min(u, v) > a) { a = Math.min(u, v); k = i; } b = Math.min(b, Math.max(u, v)); } if (a > 1e-5 && a < b && a < t) { t = a; n = [0, 1, 2].map(i => i === k ? -Math.sign(d[i]!) : 0) as unknown as V; } }
  return { t, n };
}
let state = 11; const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
/** A way over a face, more of them near its normal. */
function way(n: V): V { const u = random(), a = 2 * Math.PI * random(), r = Math.sqrt(u), { x, y } = lookAxes(n); return add(add([n[0] * Math.sqrt(1 - u), n[1] * Math.sqrt(1 - u), n[2] * Math.sqrt(1 - u)], x, r * Math.cos(a)), y, r * Math.sin(a)); }
function straight(p: V, n: V): number { const to = add(LAMP, p, -1), far = Math.hypot(...to), d: V = [to[0] / far, to[1] / far, to[2] / far], c = dot(n, d); return c > 0 && hit(add(p, n, 1e-4), d).t > far - 1e-3 ? c / far ** 2 : 0; }
/** What walls send on to a face, for a lamp of 1 W sr-1. */
function truth(p: V, n: V, rays: number, red = false): [number, number] {
  let a = 0, b = 0;
  for (let i = 0; i < rays; i++) { let o = p, m = n, u = 1, w = 1; for (let k = 0; k < 6; k++) { const d = way(m), h = hit(o, d), at = add(o, d, h.t), own = red && isRed(at); o = add(at, h.n, 1e-4); m = h.n; u *= own ? RED[0] : GIVES; w *= own ? RED[1] : GIVES; const s = straight(o, m); a += u * s; b += w * s; } }
  return [a / rays, b / rays];
}

const cut = (text: string, name: string) => { const i = text.indexOf(`fn ${name}(`); return text.slice(i, text.indexOf('\n}\n', i) + 3); };
const places = lampView.slice(0, lampView.indexOf('// Share of lamp i seen from p')), read = (text: string) => text.replaceAll(/textureLoad\(sun_depth, vec2i\((clamp\(s\.uv, s\.lo, s\.hi\)) \* SUN_TEXELS\), s\.layer, 0\)/g, 'at_room($1)');
const N = 1024, FACE = 341;
/** The interpreter does not cut a number to a whole one: hence `floor` where a texel is looked up. What the lamp's picture holds: depth, then red and green share of what is there; a word a texel. */
function picture(v: LampView, red: boolean): { depth: Float32Array; tint: Float32Array } {
  const rows = v.tan ? N : 2 * FACE, depth = new Float32Array(N * N), tint = new Float32Array(N * N);
  for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) {
    let l: V;
    if (v.tan) l = [((i + .5) / N * 2 - 1) * v.tan, ((j + .5) / N * 2 - 1) * v.tan, 1];
    else { const a = Math.floor(i / FACE), b = Math.floor(j / FACE), f = a + 3 * b, x = (i + .5 - a * FACE) / FACE * 2 - 1, y = (j + .5 - b * FACE) / FACE * 2 - 1, s = f & 1 ? -1 : 1; if (a > 2) continue; l = f < 2 ? [s, x, y] : f < 4 ? [y, s, x] : [x, y, s]; }
    const w = [0, 1, 2].map(k => v.x[k]! * l[0] + v.y[k]! * l[1] + v.z[k]! * l[2]) as unknown as V, h = hit(v.at, w); depth[j * N + i] = h.t < 1e8 ? v.near / h.t : 0; tint[j * N + i] = red && isRed(add(v.at, w, h.t)) ? 1 : 0;
  }
  return { depth, tint };
}
const RED: V = [.6, .08, .08], isRed = (p: V) => p[0] < .01;
const common = `${struct}
const SUN_TEXELS = 1024.0;
var<private> sun_view: SunView;
fn lamp_aims(i: u32, way: vec3f) -> f32 { return AIMS; }
@group(0) @binding(4) var<storage, read> shot: array<f32>;
fn at_room(uv: vec2f) -> f32 { let q = vec2u(floor(uv * 1024.0)); return shot[q.y * 1024u + q.x]; }
${read(places)}
@group(0) @binding(1) var<storage, read> words: array<vec4f>;
fn begin() { sun_view.lamps[0] = LampView(words[0].xyz, words[0].w, words[1].xyz, words[1].w, words[2].xyz, words[2].w, words[3].xyz, words[3].w); sun_view.most = vec4f(0.0, 0.0, 0.0, 1.0); }`;
const lamp = (tan: number, z: V = [0, 0, 1], at: V = LAMP): LampView => ({ key: 'a', at, ...lookAxes(z), tan, near: .05 });
/** Of a lamp that points: as bright as the flashlight's edge is soft. */
const aims = (v: LampView) => v.tan ? `(1.0 - smoothstep(${(.72 * Math.atan(v.tan)).toFixed(4)}, ${Math.atan(v.tan).toFixed(4)}, acos(clamp(dot(-way, sun_view.lamps[0].z), -1.0, 1.0))))` : '1.0';
interface Landed { v: LampView; depth: Float32Array; at: Float32Array }
function lands(v: LampView, red = false): Landed {
  const { depth, tint } = picture(v, red), out = new Float32Array(LAMP_BACK_BYTES / 4), whole = read(landsWgsl.slice(landsWgsl.indexOf('const LAND_LOOKS'))), own = cut(whole, 'land_tint');
  expect(own).toContain('textureLoad(lamp_tint'); expect(whole.replace(own, '')).not.toMatch(/sun_depth|lamp_tint/);
  const text = whole.replace(own, `@group(0) @binding(5) var<storage, read> tint: array<f32>;
fn land_tint(v: LampView, way: vec3f) -> vec3f { let s = lamp_place(v, way * 100.0); let q = vec2u(floor(clamp(s.uv, s.lo, s.hi) * 1024.0)); return select(vec3f(LAND_GIVES), vec3f(${RED.join(', ')}), tint[q.y * 1024u + q.x] > 0.5); }
`).replace('var tint = vec3f(0.0);', 'var tinted = vec3f(0.0);').replace('tint += w', 'tinted += w').replace('o.tint = tint / all', 'o.tint = tinted / all').replace('  let i = id.x / LAMP_BACKS;', '  begin();\n  let i = id.x / LAMP_BACKS;').replace('@workgroup_size(32)', '@workgroup_size(1)');   // the interpreter takes 32 for 3
  new WgslExec(new WgslParser().parse(`${common.replace('AIMS', aims(v))}\n@group(0) @binding(0) var<storage, read_write> lands_at: array<LampBack>;\n${text}`)).dispatchWorkgroups('lamp_lands', [LAMP_BACKS, 1, 1], { 0: { 0: out, 1: lampWords([v]), 4: depth, 5: tint } });
  return { v, depth, at: out };
}
/** Red and green of what comes to each face. */
function back({ v, depth, at }: Landed, faces: readonly (readonly [V, V])[]): [number, number][] {
  const out = new Float32Array(2 * faces.length), text = read(cut(itemWgsl, 'item_back')); expect(text).not.toContain('sun_depth');
  new WgslExec(new WgslParser().parse(`${common.replace('AIMS', aims(v))}
struct Air { lamps: array<vec4f, 8> }
var<private> air: Air;
var<private> corner_sky: f32 = 0.0;
const ITEM_GIVES = ${GIVES};
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read> faces: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> out: array<f32>;
${text}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  begin(); air.lamps[1] = vec4f(1.0);
  for (var k = 0u; k < LAMP_BACKS; k++) { sun_view.backs[k] = LampBack(given[3u * k].xyz, given[3u * k].w, given[3u * k + 1u].xyz, given[3u * k + 1u].w, given[3u * k + 2u].xyz, given[3u * k + 2u].w); }
  let got = item_back(faces[2u * id.x].xyz, faces[2u * id.x + 1u].xyz); out[2u * id.x] = got.x; out[2u * id.x + 1u] = got.y;
}`)).dispatchWorkgroups('main', [faces.length, 1, 1], { 0: { 0: at, 1: lampWords([v]), 2: new Float32Array(faces.flatMap(([p, n]) => [...p, 0, ...n, 0])), 3: out, 4: depth } });
  return faces.map((_, i) => [out[2 * i]!, out[2 * i + 1]!]);
}
const some = (n: number, make: () => readonly [V, V]) => Array.from({ length: n }, make), mean = (a: readonly number[]) => a.reduce((s, x) => s + x, 0) / a.length;

describe('light of a lamp that walls send on', () => {
  const ball = lamp(0), room = lands(ball), at = room.at;
  it('begins where the lamp shines: on the walls of its room, turned to it, and gives on all that it sends', () => {
    let all = 0, off = 0;
    for (let k = 0; k < LAMP_BACKS; k++) {
      const [x, y, z, , a, b, c, gives] = at.subarray(12 * k, 12 * k + 8) as unknown as number[]; if (!gives) continue; all += gives!;
      const p: V = [x!, y!, z!], n: V = [a!, b!, c!], to = add(p, LAMP, -1), far = Math.hypot(...to), h = hit(LAMP, [to[0] / far, to[1] / far, to[2] / far]); off += Math.abs(h.t - far) / far / LAMP_BACKS; expect(dot(n, to)).toBeLessThan(0);
    }
    // A mean of looks round a corner lies a little before it.
    expect(off).toBeLessThan(.12); expect(all).toBeCloseTo(4, 1);   // 4 pi over pi
  });
  it('lights what the lamp itself does not reach, near to many rays, and the room beside it hardly', () => {
    state = 11; const u = random, faces = {
      roof: some(16, () => [[.1 + 4.8 * u(), .1 + 3.8 * u(), 2.599], [0, 0, -1]]), wall: some(16, () => [[.1 + 4.8 * u(), .001, .1 + 2.4 * u()], [0, 1, 0]]), 'under the table': some(16, () => [[1.3 + 1.4 * u(), 1.5 + .8 * u(), .001], [0, 0, 1]]),
      'floor next door': some(16, () => [[5.3 + 3.6 * u(), .1 + 3.8 * u(), .001], [0, 0, 1]]), 'far wall next door': some(16, () => [[8.999, .1 + 3.8 * u(), .1 + 2.4 * u()], [-1, 0, 0]]) } as const;
    const rows: string[] = [], got: Record<string, [is: number, is_: number, off: number]> = {};
    for (const [name, list] of Object.entries(faces)) { const now = back(room, list).map(x => x[0]), want = list.map(([p, n]) => truth(p, n, 1500)[0]); got[name] = [mean(now), mean(want), mean(now.map((x, i) => Math.abs(x - want[i]!)))]; rows.push(`${name}: ${mean(now).toFixed(4)}, true ${mean(want).toFixed(4)}, off by ${got[name]![2].toFixed(4)}`); }
    console.log(rows.join('\n'));
    // Before it was none at all: the error was the whole of the truth.
    for (const name of ['roof', 'wall', 'under the table']) expect(got[name]![2], rows.join('\n')).toBeLessThan(.65 * got[name]![1]);
    for (const name of ['floor next door', 'far wall next door']) expect(got[name]![0], rows.join('\n')).toBeLessThan(.15 * got.wall![1]);
  }, 300000);
  // Weaker close to the wall than many rays have it: 32 places are few there. 2048 of them would give 1.7 of the true 1.8, twice as many 1.4.
  it('has the colour of the wall it comes from', () => {
    state = 11; const u = random, near = some(16, () => [[.1 + .7 * u(), .1 + 3.8 * u(), 2.599], [0, 0, -1]] as const), far = some(16, () => [[4.2 + .7 * u(), .1 + 3.8 * u(), 2.599], [0, 0, -1]] as const), rows: string[] = [], red = lands(ball, true);
    const hue = (list: readonly (readonly [number, number])[]) => mean(list.map(x => x[0])) / mean(list.map(x => x[1]));
    for (const [name, list, least] of [['roof by the red wall', near, 1.35], ['roof far from it', far, 1.02]] as const) { const now = hue(back(red, list)), want = hue(list.map(([p, n]) => truth(p, n, 1500, true))), grey = hue(back(room, list)); rows.push(`${name}: red over green ${now.toFixed(2)}, true ${want.toFixed(2)}, all walls grey ${grey.toFixed(2)}`); expect(grey).toBeCloseTo(1, 4); expect(now, rows.at(-1)).toBeGreaterThan(least); expect(Math.abs(now / want - 1), rows.at(-1)).toBeLessThan(.25); }
    console.log(rows.join('\n'));
  }, 300000);
  it('of a lamp that points somewhere begins in its light alone', () => {
    const down = lands(lamp(.6, [0, 0, -1])).at; let n = 0;
    for (let k = 0; k < LAMP_BACKS; k++) if (down[12 * k + 7]) { n++; expect(down[12 * k + 2]!).toBeLessThan(.8); expect(Math.hypot(down[12 * k]! - LAMP[0], down[12 * k + 1]! - LAMP[1])).toBeLessThan(.6 * 2.25 * 1.2); }
    expect(n).toBeGreaterThan(.8 * LAMP_BACKS);
  });
  it('does not jump while a flashlight is turned slowly past a table and a cupboard', () => {
    state = 11; const u = random, faces = [...some(14, () => [[.1 + 4.8 * u(), .1 + 3.8 * u(), 2.599], [0, 0, -1]] as const), ...some(14, () => [[.1 + 4.8 * u(), .001, .1 + 2.4 * u()], [0, 1, 0]] as const), ...some(14, () => [[1.3 + 1.4 * u(), 1.5 + .8 * u(), .001], [0, 0, 1]] as const)];
    // Half a degree a picture: 30 degrees a second. Over 14 degrees that take in the table's edge and the cupboard's.
    const seen = Array.from({ length: 29 }, (_, i) => { const a = (4 + .5 * i) * Math.PI / 180, l = Math.hypot(1, .25), z: V = [Math.cos(a) / l, Math.sin(a) / l, -.25 / l]; return back(lands(lamp(.6, z, [.6, 2.2, 1.5])), faces).map(x => x[0]); });
    const level = mean(seen.flat()), steps = seen.slice(1).flatMap((now, i) => now.map((x, k) => Math.abs(x - seen[i]![k]!) / Math.max((x + seen[i]![k]!) / 2, .1 * level))).sort((a, b) => a - b), whole = seen.slice(1).map((now, i) => Math.abs(mean(now) - mean(seen[i]!)) / level);
    const say = `from picture to picture: one place ${(100 * mean(steps)).toFixed(1)} % of its light, one in a hundred ${(100 * steps[Math.floor(.99 * steps.length)]!).toFixed(1)} %; all together at most ${(100 * Math.max(...whole)).toFixed(1)} %`; console.log(say);
    expect(level).toBeGreaterThan(0); expect(mean(steps), say).toBeLessThan(.03); expect(steps[Math.floor(.99 * steps.length)]!, say).toBeLessThan(.2); expect(Math.max(...whole), say).toBeLessThan(.03);
  }, 600000);
});
