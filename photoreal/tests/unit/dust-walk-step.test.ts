import { describe, expect, it } from 'vitest';
import march from '../../src/shaders/photometric/dust-volume-march.wgsl?raw';

// The march's t counts from an origin moved toward the galaxy for a distant eye
// (obs.screen_cfg.z), so a rule about distance from the eye must not read t itself.
describe('fine dust walk step', () => {
  const body = march.match(/fn ks_walk_step\(plain: f32, scale: f32, from_eye: f32\) -> f32 \{ return (.*?); \}/)?.[1];
  const calls = [...march.matchAll(/= ks_walk_step\((.*)\); \}/g)].map(m => m[1]!.split(', ').at(-1)!);
  const step = new Function('plain', 'scale', 'from_eye', 'min', 'max', `return ${body}`);
  const fromEye = (arg: string, t: number, near: number) => new Function('t', 'g', `return ${arg}`)(t, { near }) as number;

  it('is the same step wherever t counts from', () => {
    expect(body).toBeDefined();
    expect(calls).toHaveLength(3); // dense1, denseN, prim
    for (const arg of calls) for (const shift of [0, 0.7, 250]) for (const at of [0.001, 0.02, 1, 260]) {
      const dt = step(0.05, 3, fromEye(arg, at - shift, -shift), Math.min, Math.max);
      expect(dt).toBeCloseTo(step(0.05, 3, at, Math.min, Math.max), 9);
    }
  });

  it('starts short at the eye and keeps its full length far away', () => {
    expect(step(0.05, 3, 0, Math.min, Math.max)).toBeCloseTo(0.0125);
    expect(step(0.05, 3, 100, Math.min, Math.max)).toBeCloseTo(0.15);
  });
});
