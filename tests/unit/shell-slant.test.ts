import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shells from '../../src/shaders/photometric/dust-shells.wgsl?raw';

const fn = (name: string) => { const a = shells.indexOf(`fn ${name}(`), line = shells.slice(a, shells.indexOf('\n', a)); if (a < 0) throw Error(name); return line.endsWith('}') ? line : shells.slice(a, shells.indexOf('\n}', a) + 2); };
const law = (z: number, h: number) => 1 / Math.cosh(0.906899682 * z / h) ** 2;
const way = (o: number[], u: number[], a: number, b: number, h: number, n = 20000) => { let s = 0; for (let i = 0; i < n; i++) s += law(o[2]! + u[2]! * (a + (b - a) * (i + 0.5) / n), h); return s * (b - a) / n; };
const exit = (o: number[], u: number[], R: number) => { const b = o.reduce((s, x, i) => s + x * u[i]!, 0), c = o.reduce((s, x) => s + x * x, 0); return -b + Math.sqrt(b * b - c + R * R); };
// The interpreter's own cosh is a cosine.
const run = (body: string, n: number) => { const out = new Float32Array(n);
  new WgslExec(new WgslParser().parse(`fn t_cosh(x: f32) -> f32 { return 0.5 * (exp(x) + exp(-x)); } fn t_sinh(x: f32) -> f32 { return 0.5 * (exp(x) - exp(-x)); }\n${fn('sh_slab').replace(/\b(cosh|sinh)\(/g, 't_$1(')}\n${fn('sh_ratio')}\n@group(0) @binding(0) var<storage, read_write> o: array<f32>;\n@compute @workgroup_size(1) fn main() { ${body} }`)).dispatchWorkgroups('main', 1, { 0: [out] }); return out; };

describe('the way of a copy\'s ray through the disc against the frame\'s', () => {
  it('has the length of a smooth layer in closed form, along it, across it and far above', () => {
    const f = (x: number) => x.toFixed(9), cases = [[0.02, 0, 1, 0.1], [0.02, 1e-6, 1, 0.1], [0.02, -0.05, 2, 0.1], [0.1, -1, 3, 0.02], [0.4, 0.3, 2, 0.1], [-0.3, 0.2, 3, 0.3], [1, 0.001, 1, 0.12]];
    const out = run(cases.map((c, i) => `o[${i}] = sh_slab(${c.map(f).join(', ')});`).join(' '), cases.length);
    cases.forEach(([z, up, len, h], i) => { const want = way([0, 0, z!], [0, 0, up!], 0, len!, h!); expect(Math.abs(out[i]! / want - 1), `${i}: ${out[i]} for ${want}`).toBeLessThan(2e-3); });
  });

  // What the reader does (sh_slant), written out: copies 22 % of their distance behind and ahead of the eye must show the same mean column.
  it('brings the columns of a copy from behind and of one from ahead to the frame\'s own', () => {
    const h = 0.1, R = 1.37, R1 = 2.92; let worst = 0, before = 0, far = 0;
    for (const height of [0.05, 0.3, 1, 3, 10]) for (const deg of [-60, -30, -12, -8, -5, -3, -1.5, 0, 1, 3, 6, 40]) {
      const eye = [0, 0, height], d = [Math.cos(deg * Math.PI / 180), 0, Math.sin(deg * Math.PI / 180)], got: number[] = [], raw: number[] = [];
      for (const off of [0.22, -0.22]) {
        const back = [off * R, 0, 0], back1 = [off * R1, 0, 0]; // the frame's eye from the copies' own
        const s0 = exit(back, d, R), s1 = exit(back1, d, R1), s = Math.sqrt(s0 * s1), to = back.map((x, i) => x + d[i]! * s), l = Math.hypot(...to), u = to.map(x => x / l), end = exit(back1.map((x, i) => x - back[i]!), u, R1);
        const copy = way(eye, u, R, end, h), f = (x: number) => x.toFixed(9);
        const [here, there, q] = run(`o[0] = sh_slab(${f(eye[2]! + d[2]! * s0)}, ${f(d[2]!)}, ${f(s1 - s0)}, ${f(h)}); o[1] = sh_slab(${f(eye[2]! + u[2]! * R)}, ${f(u[2]!)}, ${f(end - R)}, ${f(h)}); o[2] = sh_ratio(o[0], o[1], ${f(h)});`, 3);
        const own = way(eye, d, s0, s1, h), part = Math.max(own, h); // against the way straight through the disc, where there is less
        expect(q).toBeGreaterThanOrEqual(0.5); expect(q).toBeLessThanOrEqual(2); if (Math.max(here!, there!) < 1e-4 * h) far = Math.max(far, Math.abs(q! - 1));
        raw.push((copy - own) / part); got.push((copy * q! - own) / part);
      }
      before = Math.max(before, ...raw.map(Math.abs)); worst = Math.max(worst, ...got.map(Math.abs));
    }
    console.log(`column of a copy against the frame's, at worst: ${(100 * before).toFixed(1)} % as stored, ${(100 * worst).toFixed(2)} % as drawn; far from the disc the factor is 1 within ${far.toExponential(1)}`);
    expect(before).toBeGreaterThan(0.1); expect(worst).toBeLessThan(0.02); expect(far).toBeGreaterThan(0); expect(far).toBeLessThan(0.01);
  });
});
