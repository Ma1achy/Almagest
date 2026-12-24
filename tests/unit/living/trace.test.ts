import { describe, expect, it } from 'vitest';
import { livingPart } from '../../../src/photometric/body/living/compose';
import { holePart } from '../../../src/photometric/body/hole/layer';
import { starPart } from '../../../src/photometric/body/star';
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import { ringPart } from '../../../src/photometric/body/ring';
import { depthAt, drops, soaks, takenAt } from '../../../src/photometric/body/living/gas';
import { WORLDS } from '../../../src/photometric/body/living/record';
import { DRY, listOf } from '../../../src/photometric/body/land/relief';
void depthAt;

describe('the trace of a living planet', () => {
  it('is a part of the one trace: without it no word of it is there', () => { expect(bodyTraceCode()).not.toContain('living'); expect(bodyTraceCode([livingPart]).split('let alive = life(')).toHaveLength(2); });
  it('leaves room in what every device has, with rings and stars: a texture array and a uniform buffer for the maps of shadows', () => {
    const count = (...parts: Parameters<typeof bodyTraceCode>[0] & object) => { const t = bodyTraceCode(parts), n = (r: RegExp) => [...t.matchAll(r)].length; return { storage: n(/var<storage/g), textures: n(/@binding\(\d+\) var \w+: texture_(2d|3d|2d_array)</g) - 1, uniforms: n(/var<uniform>/g), written: n(/texture_storage/g) }; };
    // The wind's texture and its sampler stand in the text and are not read: a layout made from the shader leaves them out.
    const t = bodyTraceCode([livingPart]); expect(t).toContain('fn wind_of_pages('); expect(t.split('wind_of_pages(')).toHaveLength(2);
    const usual = count(livingPart, ringPart, starPart), all = count(livingPart, ringPart, starPart, holePart);
    expect(usual.storage).toBeLessThanOrEqual(8); expect(usual.textures).toBeLessThanOrEqual(15); expect(usual.uniforms).toBeLessThanOrEqual(11); expect(usual.written).toBeLessThanOrEqual(4);
    // With a black hole in the same system nothing is left for the maps of shadows.
    expect(all.storage).toBeLessThanOrEqual(8); expect(all.textures).toBeLessThanOrEqual(16); expect(all.uniforms).toBeLessThanOrEqual(12); expect(all.written).toBeLessThanOrEqual(4);
  });
  it('asks one function for shadows of things, on direct light alone', () => { const t = bodyTraceCode([livingPart]); expect(t.split('view_share(')).toHaveLength(3); expect(t).toMatch(/o\.beams\[k\] \*= view_share\(/); expect(t).toMatch(/fn view_share\(p: vec3f, n: vec3f, src: u32\) -> f32/); });
  it('leaves the rows of dry ground as they were', () => expect(listOf({})).toBe(DRY));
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
