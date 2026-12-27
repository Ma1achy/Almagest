import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../../../src/kinds/weather/march/field.wgsl?raw';
import layers from '../../../../src/kinds/weather/march/layers.wgsl?raw';
import { LAYER_FLOATS, layerWords, MOST_LAYERS } from '../../../../src/kinds/weather/layers';

// The march's reader of whole-weather's layers (kinds/weather/march/layers.wgsl) at 1200 places in the 20 layers with pages of the 40 old skies, against what the old program read there out of its own pages: reads-old.bin.
// A record: sky, layer, place x y z, size seen; then drops, ice, clear way. The shader's text runs here; its texels come from the core by way of a list, not a texture.
const read = (n: string) => readFileSync(new URL(`../../../${n}`, import.meta.url)), N = 1152, HALF = [11, 46, 175];
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; lumps(): void; whole_sky(w: number, s: number): void; whole_plans(w: number, s: number): void; whole_page(w: number, s: number, layer: number, ring: number, from: number, to: number): void }
const c = new WebAssembly.Instance(new WebAssembly.Module(read('../src/kinds/weather/weather.wasm')), {}).exports as unknown as Core, out = () => new Float32Array(c.memory.buffer, c.at(), c.size()).slice();
const skies = read('fixtures/weather/kinds.txt').toString().trim().split('\n').slice(0, 40).map(l => { const p = l.split('|'); return { name: p[0]!, site: p[2]!.split(' ').map(Number), t: Number(p[3]) }; });
const put = (site: number[]) => { const at = c.room(12); new Float32Array(c.memory.buffer, at, 12).set(site); };
const cut = (s: string, from: string, to: string) => { const i = s.indexOf(from), j = s.indexOf(to, i); expect(i, from).toBeGreaterThanOrEqual(0); expect(j, to).toBeGreaterThan(i); return s.slice(i, j); };
/**
 * The old program held a place as 32 bits after tens of thousands of km of drift, in steps of 4 to 16 m, and rounded twice more: the middle of a hole, and the turned place of every second grain. The reader has
 * none of the three. What each comes to is worked out here and given to it, so that the rest can be held to the old numbers. Gives the place, then what to add to a turned place, then to the way from a hole's middle;
 * last the six numbers that the hash gives a hole, for the interpreter loses the top bit of a product of 32 bits, which no chip does.
 */
const F = Math.fround;
function oldRounding(x: number, y: number, gx: number, gy: number, hours: number, key: number): number[] {
  const X = F(x - gx), Y = F(y - gy), i = Math.floor(F(X / 34)), j = Math.floor(F(Y / 34)), slot = Math.floor(F(F(hours / 1.6) + F(0.37 * (i + 3 * j)))) * 8;
  const h = (k: number) => { let v = Math.imul(i, 0x8da6b343) ^ Math.imul(j, 0xd8163841) ^ Math.imul(slot + k, 0xcb1ab31f) ^ Math.imul(83 + key, 0x9e3779b9); v ^= v >>> 15; v = Math.imul(v, 0x2c1b3c6d); v ^= v >>> 12; v = Math.imul(v, 0x297a2d39); return ((v ^ (v >>> 15)) & 0xffff) / 65536; };
  const middle = (c: number, k: number) => F(F(F(c + F(0.3)) + F(F(0.4) * h(k))) * 34) - (c + 0.3 + 0.4 * h(k)) * 34, turned = (a: number, b: number, sign: number) => F(F(F(0.8) * a) + sign * F(F(0.6) * b)) - (0.8 * a + sign * 0.6 * b);
  return [F(X + gx), F(Y + gy), turned(X, Y, 1), turned(Y, X, -1), -middle(i, 2), -middle(j, 3), h(0), h(1), h(2), h(3), h(4), h(5), 0, 0];
}
/** The interpreter lets a parameter overwrite a variable of the caller that has its name, which no chip does: here each has one of its own. */
function apart(code: string): string {
  let o = '', at = 0;
  for (const m of code.matchAll(/fn (\w+)\(([^)]*)\)[^{;]*\{/g)) {
    if (m.index < at) continue; let end = m.index + m[0].length; for (let deep = 1; deep; end++) deep += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
    let f = code.slice(m.index, end); if (!m[2]!.includes('@')) for (const [, name] of m[2]!.matchAll(/(\w+)\s*:/g)) f = f.replace(new RegExp(`(?<![.\\w])${name}\\b`, 'g'), `${m[1]}_${name}`);
    o += code.slice(at, m.index) + f; at = end;
  }
  return o + code.slice(at);
}
it('has the numbers of its struct in the same order', () => {
  const body = cut(layers, 'struct Layer {', '\n}'), rows = [...body.matchAll(/(\w+): (?:array<vec4f, (\d+)>|vec4[fi])/g)].map(m => Number(m[2] ?? 1)); expect(4 * rows.reduce((a, b) => a + b, 0)).toBe(LAYER_FLOATS); expect(layers).toContain(`const LAYERS = ${MOST_LAYERS}u;`);
});
it.runIf(existsSync(new URL('../../../fixtures/weather/reads-old.bin', import.meta.url)))('reads a layer as the old program read its own pages', () => {
  c.lumps(); const block = out(), b = read('fixtures/weather/reads-old.bin'), old = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), n = old.length / 9, off: Record<string, number[]> = {};
  const noise = `${cut(field, 'fn sm(', '\n')}\n${cut(field, 'fn hash(', '\n')}\n${cut(field, 'fn billow_at(', '\n')}\n${cut(field, 'fn billow(', '\n}')}\n}`;
  const text = layers.replace(/@group\(0\) @binding\(1[456]\)[^\n]*\n/g, '').replace(/let a = textureLoad\(t_plan, [^;]*;/, 'let a = told(ring, i).xy;').replace(/let b = textureLoad\(t_plan_rest, [^;]*;/, 'let b = told(ring, i).z;'); expect(text).not.toMatch(/textureLoad|t_plan/);
  const turned = 'vec2f(0.8 * q.x + 0.6 * q.y, 0.8 * q.y - 0.6 * q.x)', middle = '- 0.4 * vec2f(h[2], h[3])) * 34.0'; expect(text.split(turned).length).toBe(2); expect(text.split(middle).length).toBe(2); const rounded = text.replace(turned, `(${turned} + asked[2].xy)`).replace(middle, `${middle} + asked[2].zw`).replace('f32(hash(i.x, i.y, slot + k, seed) & 0xffffu) / 65536.0', 'asked[3 + k / 4][k % 4]'); expect(rounded).toContain('= asked[3 + k / 4][k % 4]');
  const exec = new WgslExec(new WgslParser().parse(apart(`${noise}
@group(0) @binding(0) var<storage, read> billows: array<vec4f>; @group(0) @binding(1) var<storage, read> whole: Whole; @group(0) @binding(2) var<storage, read> texels: array<vec4i>; @group(0) @binding(3) var<storage, read_write> asked: array<vec4f>;
fn told(ring: i32, i: vec2i) -> vec3u { for (var k = 0u; k < 8u; k++) { let t = texels[2u * k]; if (t.x == ring && t.y == i.x && t.z == i.y) { return vec3u(texels[2u * k + 1u].xyz); } } return vec3u(0u); }
${rounded}
@compute @workgroup_size(1) fn main() { let q = asked[0]; let a = layer_at(u32(asked[1].x), q.xyz, q.w); asked[0] = vec4f(a.drops, a.ice, a.way, 0.0); }`)));
  const rows = new Map<string, Uint16Array>(); let key = '', words = new ArrayBuffer(0), plans = new Float32Array(), sky = new Float32Array(), all = 0, bad = 0;
  for (let k = 0; k < n; k++) {
    const [s, g, x0, y0, z, foot, drops, ice, way] = old.subarray(9 * k, 9 * k + 9) as unknown as number[], { name, site, t } = skies[s!]!;
    if (key !== `${s}`) { key = `${s}`; rows.clear(); put(site); c.whole_sky(0, t); sky = out(); put(site); c.whole_plans(0, t); plans = out(); words = layerWords(sky, plans); }
    const at0 = 74 + 28 * g!, near = oldRounding(x0!, y0!, F(sky[at0 + 20]! * sky[4]!), F(sky[at0 + 21]! * sky[4]!), sky[4]!, sky[at0]!), x = near[0]!, y = near[1]!;
    const slot = [...Array(plans.length / 3).keys()].find(i => plans[3 * i] === g)!, told = new Int32Array(64).fill(-1), base = sky[74 + 28 * g! + 1]!, deep = Math.max(sky[74 + 28 * g! + 2]! - base, 0.03), fall = sky[74 + 28 * g! + 12]!, h = Math.max(base + 0.2 * deep - z!, 0) / Math.max(fall, 1e-9), bend = h * (0.4 + 0.6 * h);
    // The texels it will ask for: under the place, and where what falls there came from.
    [[x, y, foot!], [x - sky[74 + 28 * g! + 13]! * bend, y - sky[74 + 28 * g! + 14]! * bend, Math.max(foot!, 0.05)]].forEach(([px, py, f], part) => {
      const ring = [0, 1, 2].find(r => r >= (f! > 0.2 ? 2 : f! > 0.05 ? 1 : 0) && Math.max(Math.abs(px!), Math.abs(py!)) < HALF[r]! - 2 * HALF[r]! / N); if (ring === undefined) return; const step = 2 * HALF[ring]! / N, i = Math.floor(Math.fround((px! + HALF[ring]!) / step - 0.5)), j = Math.floor(Math.fround((py! + HALF[ring]!) / step - 0.5));
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([a, b_], m) => { const at = `${g} ${ring} ${j + b_!}`; if (!rows.has(at)) { put(site); c.whole_page(0, t, g!, ring, j + b_!, j + b_! + 1); rows.set(at, new Uint16Array(c.memory.buffer, c.at(), 2 * c.size()).slice()); } const u = rows.get(at)!, q = i + a!; told.set([ring, q, j + b_!, 0, u[2 * q]!, u[2 * q + 1]!, u[2 * N + q]!, 0], 8 * (4 * part + m)); });
    });
    const asked = new Float32Array([x, y, z!, foot!, slot, 0, 0, 0, ...near.slice(2)]); exec.dispatchWorkgroups('main', 1, { 0: { 0: block, 1: new Float32Array(words), 2: told, 3: asked } }); all++;
    const d = Math.abs(asked[0]! + asked[1]! - drops! - ice!), most = sky[74 + 28 * g! + 4]! * 1.45 + 3.2; if (d > 0.02 * most) { bad++; if (process.env.SHOW) console.log('OFF', name, g, 'size', foot, 'ours', asked[0], asked[1], 'old', drops, ice); } const o = off[`${name} ${g}`] ??= [0, 0, 0, 0]; o[0]!++; o[1] = Math.max(o[1]!, d / most); if (d > 0.02 * most) o[2]!++; o[3] = Math.max(o[3]!, asked[2]! - way!);
  }
  if (process.env.SHOW) { console.log('LAYERS', all, 'places,', bad, 'off by more than 2 %'); for (const [k, v] of Object.entries(off)) console.log('LAYER', k.padEnd(12), 'worst', v[1]!.toFixed(4), 'over', v[2], 'clear way', v[3]!.toFixed(4)); }
  expect(bad / all).toBeLessThan(0.01); expect(Math.max(...Object.values(off).map(v => v[3]!)), 'a clear way longer than the old one, km').toBeLessThan(0.005);
}, 600000);
