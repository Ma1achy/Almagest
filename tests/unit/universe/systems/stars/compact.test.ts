/** Neutron stars and white dwarfs: their numbers against the old program's (cloud/compact-look-4, tests of compact-objects and star3.py), and what every one from a seed must keep to. */
import { describe, expect, it } from 'vitest';
import { burstAge, COMPACTS, compactOf, crustHeat, FLARE_S, openCap, plasmaAt, spinOf } from '../../../../../src/universe/systems/stars/compact';
import { compactness, NeutronRows, neutronRows, patchSize, skinOf, type CompactLook } from '../../../../../src/kinds/star/neutron/index';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { turnOf } from '../../../../../src/universe/systems/orbits/orbit';
import { steps } from '../../../../../src/universe/time/clock';

const KEV = 1.160451812e7, view = (v: readonly number[]) => [v[0]!, v[1]!, v[2]!] as [number, number, number];
const ball = (name: keyof typeof COMPACTS) => { const k = COMPACTS[name], c: CompactLook = { star: k.compact, seed: 1, day: k.day, mass: k.mass * 1.98847e30, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], still: [1, 0, 0, 0, 1, 0, 0, 0, 1], since: 0n }; return { id: 'A', position: [0, 0, 0] as [number, number, number], radiusM: k.radius, temperatureK: k.temperature, compact: c }; };
const at = (rows: Float32Array, row: string, name: string) => rows[NeutronRows.float(row as 'heat', name as 'smear')]!;
const HARD = { channels: [4.47, 17.32, 54.77].map(k => [[1.239842e-3 / k, 1]]) as [number, number][][], z: 0 };

describe('compact stars', () => {
  it('cool and slow down by the old laws', () => {
    expect(crustHeat(1e4) / KEV).toBeCloseTo(.15 * 10 ** -.12 / Math.sqrt(1 + (1e4 / 7e5) ** 1.4), 6);
    expect(crustHeat(1e4) / KEV * 1e3).toBeGreaterThan(100); expect(crustHeat(5e5) / KEV * 1e3).toBeLessThan(65);
    for (let s = 1; s < 200; s++) { const a = spinOf(s, 0), b = spinOf(s, 1e-3), k = (b.field / 3.2e19) ** 2; expect(b.field).toBe(a.field); expect(b.day ** 2 - a.day ** 2).toBeCloseTo(2 * k * 1e6 * 31557600, 3); expect(b.day).toBeGreaterThanOrEqual(a.day); }
    expect(openCap(12000, 1)).toBeCloseTo(Math.asin(Math.sqrt(2 * Math.PI * 12000 / 299792458)), 9);
  });
  it('from any seed are stars that can be: one field, caps under half the star, hotter than the crust', () => {
    let capped = 0, strong = 0;
    for (let s = 1; s < 400; s++) { const { day, field } = spinOf(s, 1e-4), c = compactOf({ kind: 'neutron star', mass: 1.4, radius: 12000, since: 1e-4, day }, s); expect(c.field).toBe(field); expect(c.belt).toBeLessThan(c.pole); expect(c.lean).toBeLessThanOrEqual(Math.PI / 2); for (const k of c.caps) { capped++; expect(k.radius).toBeLessThan(1); expect(k.kelvin).toBeGreaterThan(c.pole); } if (field > 1e14) strong++; }
    expect(capped).toBeGreaterThan(100); expect(strong).toBeGreaterThan(0); expect(strong).toBeLessThan(40);
    expect(compactOf({ kind: 'neutron star', mass: 1.4, radius: 12000, since: 1e-4, day: .1 }, 7)).toEqual(compactOf({ kind: 'neutron star', mass: 1.4, radius: 12000, since: 1e-4, day: .1 }, 7));
  });
  it('a flare shrinks, cools and ends', () => { const p = COMPACTS['magnetar-flare'].compact.plasma!; expect(plasmaAt(p, p.age)).toMatchObject({ size: p.size, core: p.core }); expect(plasmaAt(p, 200)!.size).toBeLessThan(p.size); expect(plasmaAt(p, FLARE_S)).toBeNull(); expect(plasmaAt(p, -1)).toBeNull(); });
  it('a burst crosses the star in two and a half seconds; a strong one lifts its atmosphere', () => { expect(burstAge(.55, false)!.burnt).toBeCloseTo(.8075, 9); expect(burstAge(2.4, true)!.swell).toBeCloseTo(5.5, 6); expect(burstAge(2.4, false)!.swell).toBe(0); expect(burstAge(12, true)!.swell).toBe(0); expect(burstAge(61, true)).toBeNull(); });
  it('the shader gets the study\'s numbers', () => {
    const s = ball('magnetar-flare'), r = neutronRows(s, 3, view, HARD, 0n); expect(compactness(s)).toBeCloseTo(1.4766 * 1.4 / 12, 3); expect(at(r, 'x', 'ball')).toBe(3);
    // Where each band meets the electrons' turning: 6.1, 4.0 and 2.8 radii in the study.
    expect(at(r, 'ring', 'r')).toBeCloseTo(6.1, 0); expect(at(r, 'ring', 'g')).toBeCloseTo(4, 1); expect(at(r, 'ring', 'b')).toBeCloseTo(2.8, 0); expect(at(r, 'plasma', 'size')).toBeCloseTo(2.7, 5); expect(at(r, 'edge', 'b')).toBeCloseTo(.8, 5); expect(at(r, 'count', 'points')).toBe(140);
    const p = COMPACTS['magnetar-flare'].compact; for (const q of skinOf(p, p.plasma!, 1)) expect(Math.hypot(...q)).toBeGreaterThan(1.02); expect(patchSize(p.plasma!, 3)).toBeLessThan(1.05);
    const j = neutronRows(ball('pulsar-j0030'), 0, view, HARD, 0n); expect(at(j, 'heat', 'caps')).toBe(2); expect(at(j, 'z', 'turn')).toBeCloseTo(2 * Math.PI * 12000 * 205 / 299792458 / Math.sqrt(1 - 2 * compactness(s)), 4); expect(at(j, 'edge', 'fire')).toBe(0);
  });
  it('turns from its first axis to its second', () => { const s = makeSystem({ seed: 1, mass: 1.4, age: 5, metals: 0, compact: 'pulsar-young' }), b = s.bodies[0]!, a = turnOf(s, b, 0n), c = turnOf(s, b, steps(b.day / 100)); expect(c[0][0] * a[1][0] + c[0][1] * a[1][1] + c[0][2] * a[1][2]).toBeCloseTo(Math.sin(2 * Math.PI / 100), 6); });
});
