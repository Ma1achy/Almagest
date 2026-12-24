import { describe, expect, it } from 'vitest';
import { BEFORE, livingTrace } from '../../../src/photometric/body/living/compose';
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import { depthAt, drops, soaks, takenAt } from '../../../src/photometric/body/living/gas';
import { WORLDS } from '../../../src/photometric/body/living/record';
import { DRY, listOf } from '../../../src/photometric/body/land/relief';
void depthAt;

describe('the trace of a living planet', () => {
  it('holds the plain trace, with one line put in', () => {
    const plain = bodyTraceCode(), alive = livingTrace(plain), at = plain.indexOf(BEFORE);
    expect(plain).not.toContain('living'); expect(at).toBeGreaterThan(0);
    expect(alive.startsWith(plain.slice(0, at))).toBe(true); expect(alive).toContain(plain.slice(at));
  });
  it('fails aloud where the trace has no such place', () => expect(() => livingTrace('fn main() {}')).toThrow());
  it('stays within what every device has: 8 storage buffers, 16 textures, 12 uniform buffers, 4 storage textures', () => {
    const t = livingTrace(bodyTraceCode()), n = (r: RegExp) => [...t.matchAll(r)].length;
    expect(n(/var<storage/g)).toBeLessThanOrEqual(8); expect(n(/:\s*texture_(2d|3d|cube|2d_array)</g)).toBeGreaterThan(5);
    expect(n(/@binding\(\d+\) var \w+: texture_(2d|3d|2d_array)</g)).toBeLessThanOrEqual(16); expect(n(/var<uniform>/g)).toBeLessThanOrEqual(12); expect(n(/texture_storage/g)).toBeLessThanOrEqual(4);
  });
  it('leaves the rows of dry ground as they were', () => expect(listOf({ seed: 1, gravity: 1, oldestGyr: 1 })).toBe(DRY));
});

describe('gases, water and drops by wavelength', () => {
  const p = WORLDS.wet, down = (um: number) => { let s = 0; for (let h = 50; h < 60000; h += 100) s += 100 * takenAt(p, 7600, h, um); return s; };
  it('are clear in the visible and at 10 um and a few cm, shut at 2.7, 6.3 and 15 um and in the far infrared', () => {
    for (const um of [0.45, 0.55, 1.65, 2.2]) expect(down(um)).toBeLessThan(0.15);
    expect(down(10.8)).toBeLessThan(0.7); expect(down(3e4)).toBeLessThan(0.05);
    for (const um of [2.7, 6.3, 15, 100, 0.25]) expect(down(um)).toBeGreaterThan(5);
  });
  it('make water dark in the near infrared and clear in the blue', () => { expect(soaks(0.45)).toBeLessThan(0.05); expect(soaks(1)).toBeGreaterThan(20); expect(soaks(10)).toBeGreaterThan(1e4); });
  it('let radio through cloud, and keep the visible', () => { expect(drops(0.55).keeps).toBeGreaterThan(0.95); expect(drops(3).keeps).toBeLessThan(0.3); expect(drops(3e4).depth).toBeLessThan(0.02); expect(drops(11).depth).toBeGreaterThan(0.3); });
});
