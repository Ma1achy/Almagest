import { describe, expect, it } from 'vitest';
import { BEFORE, livingTrace } from '../../../src/photometric/body/living/compose';
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import { withRings } from '../../../src/photometric/body/ring';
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
  it('takes rings first and the living ball after them, and both are whole', () => {
    const plain = bodyTraceCode(), both = livingTrace(withRings(plain));
    expect(both).toContain('rings_meet(d, p, len, pixel);'); expect(both).toContain('fn light_bare('); expect(both.split('fn light_at(')).toHaveLength(2); expect(both.split('let alive = life(')).toHaveLength(2);
    // The other order puts rings into the living text too, and refuses.
    expect(() => withRings(livingTrace(plain))).toThrow();
  });
  it('leaves room in what every device has, with rings: two textures and a uniform buffer for the maps of shadows', () => {
    const t = livingTrace(withRings(bodyTraceCode())), n = (r: RegExp) => [...t.matchAll(r)].length;
    // The wind's texture and its sampler stand in the text and are not read: a layout made from the shader leaves them out.
    expect(t).toContain('fn wind_of_pages('); expect(t.split('wind_of_pages(')).toHaveLength(2);
    expect(n(/var<storage/g)).toBeLessThanOrEqual(8); expect(n(/@binding\(\d+\) var \w+: texture_(2d|3d|2d_array)</g) - 1).toBeLessThanOrEqual(14); expect(n(/var<uniform>/g)).toBeLessThanOrEqual(11); expect(n(/texture_storage/g)).toBeLessThanOrEqual(3);
  });
  it('asks one function for shadows of things, on direct light alone', () => { const t = livingTrace(bodyTraceCode()); expect(t.split('view_share(')).toHaveLength(3); expect(t).toMatch(/o\.beams\[k\] \*= view_share\(/); expect(t).toMatch(/fn view_share\(p: vec3f, n: vec3f, src: u32\) -> f32/); });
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
