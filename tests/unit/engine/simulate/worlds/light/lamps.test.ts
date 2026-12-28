import { describe, expect, it } from 'vitest';
import { burning, gathered, luminance, perLumen, shining, type Shining, type Lamp } from '../../../../../../src/engine/simulate/worlds/light/lamp';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';

const bands = { channels: [.61, .547, .462].map(x => [[x, 1] as [number, number]]), z: 0 }, dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let s = 3; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647;
const town = (n: number): Shining[] => Array.from({ length: n }, () => ({ at: [rnd() * 2 - 1, rnd() * 2 - 1, -1.5 + .01 * rnd()] as Vector3, light: [2, 1.4, .6].map(x => x * (.5 + rnd())) as Vector3, radius: 1e-4 }));
const all = (l: readonly Shining[], q: Vector3, n: Vector3): Vector3 => { const o: Vector3 = [0, 0, 0]; for (const x of l) { const t = x.at.map((v, i) => v - q[i]!) as Vector3, d2 = dot(t, t) + x.radius ** 2, h = dot(t, n), m = h >= 0 ? Math.hypot(h, x.radius) : Math.max(0, x.radius + h); for (let c = 0; c < 3; c++) o[c]! += x.light[c]! * m / d2 ** 1.5; } return o; };

describe('lamps on the ground', () => {
  it('have the light of their lumens, warm ones red and the sun\'s heat white', () => {
    expect(luminance(5772) / 1.9e9).toBeGreaterThan(.93); expect(luminance(5772) / 1.9e9).toBeLessThan(1.07); expect(luminance(2042) / 6e5).toBeGreaterThan(.93); expect(luminance(2042) / 6e5).toBeLessThan(1.07);
    const warm = perLumen(2200, bands), cool = perLumen(5772, bands); expect(warm[0] / warm[2]).toBeGreaterThan(4 * cool[0] / cool[2]); expect(warm[1] / cool[1]).toBeGreaterThan(.7); expect(warm[1] / cool[1]).toBeLessThan(1.25);
  });
  it('are added up into groups that keep all their light', () => {
    const t = town(5000), g = gathered(t, 1e-4), sum = (l: Shining[], c: number) => l.reduce((a, x) => a + x.light[c]!, 0); expect(g.length).toBeLessThanOrEqual(256);
    for (let c = 0; c < 3; c++) expect(sum(g, c) / sum(t, c)).toBeCloseTo(1, 9);
    let a = 0, b = 0; for (let i = 0; i < 200; i++) { const q: Vector3 = [rnd() * 2 - 1, rnd() * 2 - 1, -1.52]; a += all(t, q, [0, 0, 1])[1]; b += all(g, q, [0, 0, 1])[1]; } expect(Math.abs(b / a - 1)).toBeLessThan(.25);
  });
  it('burn when it is dark there', () => {
    expect(burning(20)).toBe(0); expect(burning(-8)).toBe(1); expect(burning(-1)).toBeGreaterThan(.2); expect(burning(-1)).toBeLessThan(.8);
    const lamps: Lamp[] = [{ at: [6e6, 0, 0], lumens: 5000, kelvin: 2700, radiusM: .1 }, { at: [0, 6e6, 0], lumens: 5000, kelvin: 2700, radiusM: .1 }], same = (v: Vector3) => v;
    expect(shining(lamps, same, [2e4, 2e4, 0], [[1, 0, 0]], bands, 1e-3)).toHaveLength(1); expect(shining(lamps, same, [6001, 0, 0], [[-1, 0, 0]], bands, 1e-3)).toHaveLength(1);
  });
});
