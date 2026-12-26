// How much of the ground that a face looks down on lies in the sun (surface/item-light.wgsl, item_ground_lit), against the sum over the ground. A wall stands on level ground; the look into the
// sun view is put in by hand.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import itemWgsl from '../../../src/engine/surface/item-light.wgsl?raw';

const fn = (code: string, name: string) => { const i = code.indexOf(`fn ${name}(`), line = code.slice(i, code.indexOf('\n', i)); return line.endsWith('}') ? line : code.slice(i, code.indexOf('\n}\n', i) + 3); };
/** A wall 3 m high and 10 m long in the plane x = 0, z up. The sun stands `e` degrees high, on the side of x > 0 or behind it, `round` degrees from square on. */
const HIGH = 3, LONG = 10;
interface Case { e: number; round: number; behind: boolean }
const way = ({ e, round, behind }: Case) => { const a = round * Math.PI / 180, q = e * Math.PI / 180; return [(behind ? -1 : 1) * Math.cos(q) * Math.cos(a), Math.cos(q) * Math.sin(a), Math.sin(q)] as const; };
const lit = (s: readonly number[], x: number, y: number) => { if (x * s[0]! >= 0) return 1; const t = -x / s[0]!; return t * s[2]! > HIGH || Math.abs(y + t * s[1]!) > LONG / 2 ? 1 : 0; };
/** The sum: ground seen from a face at height z that looks along +x, each piece by its share of the light. */
const summed = (s: readonly number[], z: number) => { let sum = 0, all = 0; for (let i = 0; i < 160; i++) for (let j = 0; j < 160; j++) { const q = Math.tan((i + .5) / 160 * 1.5), x = q * z, a = Math.tan(((j + .5) / 160 - .5) * 3), y = a * Math.hypot(x, z), r2 = x * x + y * y + z * z, w = x * z / (r2 * r2) * (1 + q * q) * z * (1 + a * a) * Math.hypot(x, z); all += w; sum += w * lit(s, x, y); } return sum / all; };
const text = (s: readonly number[]) => `struct Head { at: vec3f }
struct SunView { src: u32 }
var<private> sun_view: SunView;
@group(0) @binding(0) var<storage, read> z: array<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
fn view_open(p: vec3f) -> f32 {
  let s = vec3f(${s.map(x => x.toFixed(6)).join(', ')});
  if (p.x * s.x >= 0.0) { return 1.0; }
  let t = -p.x / s.x;
  return select(0.0, 1.0, t * s.z > ${HIGH}.0 || abs(p.y + t * s.y) > ${LONG / 2}.0);
}
const GROUND_LOOKS = 8u;
${fn(itemWgsl, 'item_ground_lit')}
`;
const looked = (s: readonly number[], zs: number[]) => {
  const out = new Float32Array(zs.length);
  new WgslExec(new WgslParser().parse(`${text(s)}@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { sun_view.src = 0u; out[id.x] = item_ground_lit(Head(vec3f(0.0)), vec3f(0.0, 0.0, z[id.x]) / 1000.0, vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), 0u); }`)).dispatchWorkgroups('main', [zs.length, 1, 1], { 0: { 0: new Float32Array(zs), 1: out } });
  return [...out];
};
describe('the ground at the foot of a wall', () => {
  const heights = [.3, .8, 1.5, 2.2, 2.9];
  it('gives all it has on the lit side', () => { for (const x of looked(way({ e: 25, round: 20, behind: false }), heights)) expect(x).toBe(1); });
  it('is the ground below for a face that looks straight down, and nothing goes wrong for one that looks up', () => {
    const s = way({ e: 45, round: 0, behind: true }), of = (n: string) => { const out = new Float32Array(1); new WgslExec(new WgslParser().parse(`${text(s)}
@compute @workgroup_size(1) fn main() { sun_view.src = 0u; out[0] = item_ground_lit(Head(vec3f(8.0, 0.0, 0.0)), vec3f(8.0, 0.0, 0.5) / 1000.0, vec3f(0.0, 0.0, 1.0), ${n}, 0u); }`)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: new Float32Array(1), 1: out } }); return out[0]!; };
    expect(of('vec3f(0.0, 0.0, -1.0)')).toBe(1); expect(of('vec3f(0.0, 0.0, 1.0)')).toBeGreaterThanOrEqual(0); expect(of('normalize(vec3f(1.0, 0.0, -1.0))')).toBe(1);
  });
  it('gives little in the wall\'s own shade, as the sum over the ground has it', () => {
    let off = 0, more = 0, was = 0, n = 0; const rows: string[] = [];
    for (const c of [{ e: 12, round: 0, behind: true }, { e: 25, round: 20, behind: true }, { e: 45, round: 0, behind: true }, { e: 65, round: 30, behind: true }]) { const s = way(c); looked(s, heights).forEach((x, i) => { const t = summed(s, heights[i]!); rows.push(`sun ${c.e}, ${heights[i]} m up: ${x.toFixed(2)}, true ${t.toFixed(2)}`); off += Math.abs(x - t); more += x - t; was += 1 - t; n++; }); }
    console.log(rows.join('\n') + `\nmean error ${(off / n).toFixed(3)}, too much by ${(more / n).toFixed(3)}; as it was, all ground lit: ${(was / n).toFixed(3)}`);
    expect(off / n).toBeLessThan(.06); expect(Math.abs(more / n)).toBeLessThan(.03);
  });
});
