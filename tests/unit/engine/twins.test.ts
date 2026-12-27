/** Each .twin file: made again it is the same bytes, and it gives what the real shader gives on the WGSL interpreter. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import kind from '../../../src/engine/kind.wgsl?raw';
import * as ball from '../../../src/engine/surface/ball.twin';
import { TWINS, translate, write } from '../../../tools/twin.mjs';

const root = join(import.meta.dirname, '../../..');

/** The shader's own functions, asked for one call. */
function shader(source: string, names: string[], call: string): number[] {
  const whole = (name: string) => { const i = source.search(new RegExp(`^(fn|const) ${name}\\b`, 'm')); return source.slice(i, source.indexOf(source[i] === 'f' ? '\n}' : ';\n', i) + 2); };
  const text = `${names.map(whole).join('\n')}\n@group(0) @binding(0) var<storage, read_write> out_: array<f32, 3>;\n@compute @workgroup_size(1) fn run() { let v = ${call}; out_[0] = v.x; out_[1] = v.y; out_[2] = v.z; }`;
  const exec = new WgslExec(new WgslParser().parse(text)), out = new Float32Array(3);
  exec.dispatchWorkgroups('run', [1, 1, 1], { 0: { 0: out } });
  return [...out];
}

it('has no .twin file that the tool does not write', () => {
  const there = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter(f => f.includes('.twin.')).map(f => `src/${f}`);
  // Written by hand before the tool was: on the list of tools/rules.json, which only shrinks.
  const byHand = ['src/kinds/remnant/map.twin.ts'];
  expect(there.filter(f => !byHand.includes(f)).sort()).toEqual(Object.keys(TWINS).sort());
});

it.each(Object.keys(TWINS))('%s is what the tool writes now', path => { expect(readFileSync(join(root, path), 'utf8')).toBe(write(root, path)); });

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
