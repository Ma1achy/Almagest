import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import kind from '../../../../src/engine/render/shaders/kind.wgsl?raw';
import * as ball from '../../../../src/engine/simulate/surface/ball.twin';
import { TWINS, translate, write } from '../../../../tools/build/twin.mjs';
import { RUST_LAWS, rustFile, rustLaw, scalarLaw } from '../../../../tools/build/twin-scalar.mjs';

const root = join(import.meta.dirname, '../../../..');

function shader(source: string, names: string[], call: string): number[] {
  const whole = (name: string) => { const i = source.search(new RegExp(`^(fn|const) ${name}\\b`, 'm')); return source.slice(i, source.indexOf(source[i] === 'f' ? '\n}' : ';\n', i) + 2); };
  const text = `${names.map(whole).join('\n')}\n@group(0) @binding(0) var<storage, read_write> out_: array<f32, 3>;\n@compute @workgroup_size(1) fn run() { let v = ${call}; out_[0] = v.x; out_[1] = v.y; out_[2] = v.z; }`;
  const exec = new WgslExec(new WgslParser().parse(text)), out = new Float32Array(3);
  exec.dispatchWorkgroups('run', [1, 1, 1], { 0: { 0: out } });
  return [...out];
}

it('has no .twin file that the tool does not write', () => {
  const there = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter(f => f.includes('.twin.')).map(f => `src/${f}`);
  expect(there.sort()).toEqual(Object.keys(TWINS).sort());
});

it('builds the plain matter reference only for the tests that need it', () => {
  expect(Object.keys(TWINS)).not.toContain('src/core/physics/matter/base.twin.ts');
});

it.each(Object.keys(TWINS))('%s is what the tool writes now', path => { expect(readFileSync(join(root, path), 'utf8')).toBe(write(root, path)); });
it.each(Object.keys(RUST_LAWS))('the Rust of %s is what the tool writes now', law => { expect(readFileSync(rustFile(law), 'utf8')).toBe(rustLaw(law)); });

it('gives what the shader gives, corner for corner of the ball', () => {
  const names = ['BALL_A', 'BALL_B', 'BALL_POINTS', 'BALL_FACES', 'ball_corner'];
  for (const n of [1, 3]) for (let v = 0; v < 60 * n * n; v += n === 1 ? 1 : 7) {
    const chip = shader(kind, names, `ball_corner(${v}u, ${n}u)`);
    ball.ballCorner(v, n).forEach((x, i) => expect(Math.abs(x - chip[i]!), `corner ${v} of ${n}`).toBeLessThan(2e-6));
  }
});

it('gives what the shader gives for a folded way', () => {
  for (const q of [[0, 0], [0.3, -0.2], [0.9, 0.9], [-0.8, 0.7], [-1, -1], [0.6, -0.55]]) {
    const chip = shader(kind, ['unfolded'], `unfolded(vec2f(${q[0]!.toFixed(4)}, ${q[1]!.toFixed(4)}))`);
    ball.unfolded(q).forEach((x, i) => expect(x, String(q)).toBeCloseTo(chip[i]!, 5));
  }
});

it('rounds f32 and wraps u32 as a chip does, and says what it cannot take', () => {
  const made = translate('fn f(a: u32, b: f32) -> u32 { return a * 2654435761u + u32(b * 0.1); }', ['f']);
  expect(made).toContain('Math.imul');
  expect(made).toContain('Math.fround');
  expect(() => translate('fn g(a: f32) -> f32 { return exp2(a); }', ['g'])).toThrow('exp2');
});

it('uses deterministic transcendentals in the registered galaxy twins', () => {
  const profile = write(root, 'src/makers/cosmos/galaxy/physics/gas/flow/profile.twin.ts');
  expect(profile).toContain("import * as det from '../../../../../../core/math/det';");
  expect(profile).toContain('Math.fround(det.exp(');
  expect(profile).toContain('Math.fround(det.atan2(');
  const bar = write(root, 'src/makers/cosmos/galaxy/physics/stellar/bar.twin.ts');
  expect(bar).toContain('det.pow(');
  expect(bar).toContain('det.exp(');
});

it('uses deterministic powers and trigonometry in the tree spray twin', () => {
  const spray = write(root, 'src/engine/simulate/life/tree/spray.twin.ts');
  expect(spray).toContain("import * as det from '../../../../core/math/det';");
  expect(spray).toContain('det.cos(');
  expect(spray).toContain('det.exp(');
  expect(spray).toContain('det.pow(');
});

it('writes the choices of a scalar law, one inside another, as the processor has them', () => {
  const law = 'fn part(x: f32) -> f32 { return select(sign(x), select(max(x, 2.0), 3.0, x > 1.0), abs(x) < 4.0); }';
  expect(scalarLaw(law, ['part'])).toBe('export function part(x: number): number { return (Math.abs(x) < 4.0 ? (x > 1.0 ? 3.0 : Math.max(x, 2.0)) : Math.sign(x)); }');
});
