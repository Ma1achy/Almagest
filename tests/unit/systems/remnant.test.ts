import { describe, expect, it } from 'vitest';
import { worldKind } from '../../../src/names/where';
import { placed, systemFrame } from '../../../src/photometric/body/system';
import { sceneFrame } from '../../../src/photometric/scene/frames';
import { makeSystem } from '../../../src/universe/systems/make';
import { places } from '../../../src/universe/systems/orbit';
import { BORN, left, lone, oldest, remnant, widowed } from '../../../src/universe/systems/remnant';
import { trouble } from '../../../src/universe/systems/stable';
import { AU, EARTH_KG, SUN_KG, SUN_M, gravity, periodOf, stars } from '../../../src/universe/systems/record';

const many = Array.from({ length: 1500 }, (_, i) => makeSystem({ seed: 7000 + i, mass: 1, age: 1 + i % 11, metals: 0, light: .3 + (i % 5) * .3 })), gone = many.filter(s => stars(s).some(b => b.gone));
describe('stars whose life is over', () => {
  it('leave what their mass says', () => {
    expect(remnant(3, 5, 0, .5).gone!.kind).toBe('white dwarf'); expect(remnant(12, 5, 0, .5).gone!.kind).toBe('neutron star'); expect(remnant(40, 5, 0, .5).gone!.kind).toBe('black hole');
    expect(left(1, 0)).toBeCloseTo(.569, 3); expect(left(40, -2)).toBeGreaterThan(left(40, 0));
    // A white dwarf of .6 suns: an Earth across, and some 8,000 K after a billion years.
    const w = remnant(2, 1 + 10 * 2 ** -2.5, 0, .5); expect(w.radius).toBeGreaterThan(6e6); expect(w.radius).toBeLessThan(1.1e7); expect(w.temperature).toBeGreaterThan(6500); expect(w.temperature).toBeLessThan(10500);
  });
  it('are the companions of old stars more than of young ones, and were always the heavier', () => {
    expect(widowed(1, .01).share).toBeLessThan(widowed(1, 5).share); expect(widowed(1, 5).share).toBeGreaterThan(.03); expect(widowed(1, 5).share).toBeLessThan(.25); expect(lone(10).each).toBeGreaterThan(lone(1).each);
    expect(gone.length).toBeGreaterThan(20); for (const s of gone) for (const b of stars(s).filter(b => b.gone)) { expect(b.gone!.born).toBeGreaterThanOrEqual(.999 * oldest(s.spec.age)); expect(b.mass / SUN_KG).toBeLessThan(b.gone!.born); }
  });
  it('last, with finite numbers, and are drawn as bare hot balls or not at all', () => {
    for (const s of gone) {
      expect(trouble(s), String(s.spec.seed)).toEqual([]); for (const p of places(s, 10n ** 20n).values()) expect(p.every(Number.isFinite)).toBe(true); JSON.stringify(s, (_, v) => { if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true); return v; });
      const scene = placed(s, systemFrame(s, sceneFrame(1), [0, 0, 0]), 0n, null); for (const b of stars(s).filter(b => b.gone)) { const x = scene.spheres.find(q => q.id === b.id); if (b.gone!.kind === 'black hole') expect(x).toBeUndefined(); else { expect(x!.star).toBeUndefined(); expect(x!.radiusM).toBe(b.radius); } }
    }
  });
  it('swallowed what was near: no planet of a white dwarf inside 3 AU, and none round what exploded', () => {
    for (const s of gone) for (const b of s.bodies.filter(b => b.kind === 'planet')) { const g = stars(s).find(x => x.gone && b.about!.includes(x.id)); if (!g) continue; expect(g.gone!.kind).toBe('white dwarf'); expect(b.orbit!.a * (1 - b.orbit!.e)).toBeGreaterThan(2.9 * AU); }
    const alone = makeSystem({ seed: 5, mass: 1, dead: BORN[63]!, age: 6, metals: 0, light: 1e-4 }); expect(stars(alone).length).toBe(1); expect(alone.bodies[0]!.radius).toBeLessThan(.02 * SUN_M);
  });
});
describe('moons are worlds', () => {
  const moons = many.flatMap(s => s.bodies.filter(b => b.kind === 'moon').map(b => ({ s, b })));
  it('have air and warmth by the law of planets; seas only where light and tide keep them warm', () => {
    for (const { b } of moons) { if (b.make === 'sea') { expect(b.air).toBeGreaterThan(2e4); expect(b.warmth).toBeGreaterThan(200); expect(b.warmth).toBeLessThan(330); } if (b.air > 2e4) expect(b.mass).toBeGreaterThan(1e22); }
    expect(moons.some(m => (m.b.tide ?? 0) > .5)).toBe(true); console.log('MOONS', moons.length, 'air', moons.filter(m => m.b.air > 2e4 && !m.b.twin).length, 'sea', moons.filter(m => m.b.make === 'sea').map(m => (m.b.mass / EARTH_KG).toFixed(3) + (m.b.twin ? ' twin' : '')).join());
  });
  it('icy ones with air are drawn with it: nitrogen and methane under a haze as deep as their gas', () => {
    const cold = moons.filter(m => m.b.make === 'ice' && m.b.air > 50 && m.b.air < 2e5 && m.b.warmth < 150); expect(cold.length).toBeGreaterThan(20); let last = [0, 0] as [number, number];
    for (const { s, b } of cold.sort((x, y) => x.b.air / gravity(x.b) - y.b.air / gravity(y.b)).slice(-30)) {
      const f = systemFrame(s, sceneFrame(1), [0, 0, 0]), at = placed(s, f, 0n, null, 32, b.id).spheres.find(q => q.id === b.id)!, x = placed(s, f, 0n, [at.position[0] + 5 * b.radius, at.position[1], at.position[2]], 32, b.id).spheres.find(q => q.id === b.id)!;
      expect(x.air!.pressurePa).toBe(b.air); expect(x.air!.dust.depth).toBeGreaterThan(0); expect(x.air!.dust.depth).toBeLessThanOrEqual(4.5); expect(x.land).toBeUndefined(); expect(x.planet).toBeUndefined(); expect(x.air!.dust.depth).toBeGreaterThanOrEqual(.999 * last[1]); last = [b.air, x.air!.dust.depth];
    }
  });
  it('twins turn one face to each other and are both planets', () => {
    const twins = moons.filter(m => m.b.twin); expect(twins.length).toBeGreaterThan(5);
    for (const { s, b } of twins) { const p = s.bodies.find(x => x.id === b.about)!; expect(b.day / periodOf(s, b.id)).toBeCloseTo(1, 4); expect(p.day / b.day).toBeCloseTo(1, 4); expect(b.mass / p.mass).toBeGreaterThan(.29); expect(worldKind(b)).toBeTruthy(); expect(b.orbit!.a).toBeGreaterThan(2.5 * (p.radius + b.radius)); }
  });
});
describe('its place makes a system', () => {
  it('a crowd of stars takes wide companions and far planets away', () => {
    const at = (crowd: number) => Array.from({ length: 300 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 8, metals: 0, light: 1, crowd })), far = (l: ReturnType<typeof at>) => Math.max(...l.flatMap(s => s.bodies.filter(b => b.kind === 'planet').map(b => b.orbit!.a))) / AU;
    expect(far(at(20))).toBeLessThan(.5 * far(at(8))); expect(Math.max(...at(20).flatMap(s => s.pairs.map(p => p.orbit.a))) / AU).toBeLessThan(1000);
  });
  it('every body has a seed of its own', () => { for (const s of many.slice(0, 300)) { const all = s.bodies.map(b => b.seed!); expect(all.every(Number.isInteger)).toBe(true); expect(new Set(all).size).toBe(all.length); } });
});
