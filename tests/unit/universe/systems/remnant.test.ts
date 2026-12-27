import { describe, expect, it } from 'vitest';
import { worldKind } from '../../../../src/names/place/where';
import { placed, systemFrame } from '../../../../src/engine/worlds/system/index';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../src/universe/systems/make';
import { places } from '../../../../src/universe/systems/orbits/orbit';
import { BORN, feeding, left, lone, oldest, remnant, spunUp, steady, widowed } from '../../../../src/universe/systems/stars/remnant';
import { lobe } from '../../../../src/universe/systems/orbits/roche';
import { trouble } from '../../../../src/universe/systems/orbits/stable';
import { AU, EARTH_KG, SUN_KG, SUN_M, gravity, periodOf, shortestDay, stars } from '../../../../src/universe/systems/record';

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
describe('close to a living star', () => {
  const old = Array.from({ length: 12000 }, (_, i) => makeSystem({ seed: 90000 + i, mass: .5, age: 8, metals: 0, light: [.02, .1, .6, 20][i % 4]!, stars: 2 })), fed = old.filter(s => stars(s).some(b => b.feeds)), dead = old.filter(s => stars(s).some(b => b.gone));
  it('they are fed where the star fills its lobe, and only there', () => {
    console.log('FED', fed.length, 'of', dead.length, 'dead of', old.length, fed.slice(0, 12).map(s => { const g = stars(s).find(b => b.feeds)!, e = stars(s).find(b => b.id === g.feeds!.to)!; return `${e.gone!.kind} ${(g.mass / SUN_KG).toFixed(2)} ${(periodOf(s, 'AB') / 3600).toFixed(1)}h ${g.feeds!.rate.toExponential(1)}`; }).join('; '));
    expect(fed.length).toBeGreaterThan(3); expect(fed.length).toBeLessThan(.1 * dead.length);
    for (const s of dead) {
      const [g, e] = [stars(s).find(b => !b.gone)!, stars(s).find(b => b.gone)!], o = s.pairs[0]!.orbit, size = lobe(g.mass / e.mass) * o.a * (1 - o.e);
      if (g.feeds) { expect(g.feeds.to).toBe(e.id); expect(g.radius / size).toBeCloseTo(1, 6); expect(o.e).toBe(0); expect(g.feeds.rate).toBeGreaterThan(1e11); expect(g.feeds.rate).toBeLessThan(1e17); expect(trouble(s)).toEqual([]); expect(g.day / periodOf(s, 'AB')).toBeCloseTo(1, 6);
        const at = placed(s, systemFrame(s, sceneFrame(1), [0, 0, 0]), 0n, null).spheres.find(x => x.id === e.id)!; expect(at.eats?.giver).toBe(g.id); }
      else expect(g.radius).toBeLessThan(size);
    }
  });
  it('feed as known pairs do: a hole of 6.6 suns and a small star in some 7 hours, slowly, and a swollen one over days, fast; and one as heavy as its eater does not last', () => {
    const near = (m: number, r: number, m1: number) => feeding({ mass: m * SUN_KG, radius: r * SUN_M }, { mass: m1 * SUN_KG }, r * SUN_M) as { a: number; rate: number }, hours = (m: number, m1: number, a: number) => 2 * Math.PI * Math.sqrt(a ** 3 / (6.6743e-11 * (m + m1) * SUN_KG)) / 3600, YR = 31557600 / SUN_KG;
    const small = near(.6, .65, 6.6), big = near(1, 6, 9); expect(hours(.6, 6.6, small.a)).toBeGreaterThan(5); expect(hours(.6, 6.6, small.a)).toBeLessThan(8); expect(hours(1, 9, big.a) / 24).toBeGreaterThan(4); expect(hours(1, 9, big.a) / 24).toBeLessThan(8);
    expect(small.rate * YR).toBeGreaterThan(1e-10); expect(small.rate * YR).toBeLessThan(2e-8); expect(big.rate * YR).toBeGreaterThan(1e-9); expect(big.rate * YR).toBeLessThan(1e-8); expect(near(1.3, 1.3, .6)).toBe('merged'); expect(feeding({ mass: SUN_KG, radius: SUN_M }, { mass: SUN_KG }, 5 * SUN_M)).toBeNull();
    // The pieces of the published curve meet at their ends, but for .7 suns, where one law follows on another.
    for (const m of [.4342, .82, 1.17]) expect(steady(m + 1e-6)).toBeCloseTo(steady(m), 1); expect(steady(.3)).toBeCloseTo(2 / 3, 9); expect(steady(1)).toBeGreaterThan(1);
  });
  it('feeding buries the field of a neutron star and turns it up; a heavy giver has no time for that', () => {
    const b = { mass: 1.4 * SUN_KG, radius: 12000, day: 8, gone: { kind: 'neutron star', born: 12, since: 5 }, compact: { kind: 'neutron star', field: 4e12, lean: .3, leanAt: 0, pole: 1e5, belt: 1e5, caps: [] } } as unknown as Parameters<typeof spunUp>[0], per = SUN_KG / 31557600;
    const long = spunUp(b, .8 * SUN_KG, 1e-9 * per, .5, 3), short = spunUp(b, 12 * SUN_KG, 1e-4 * per, .5, 3), none = spunUp(b, .8 * SUN_KG, 1e-9 * per, 0, 3);
    expect(long.compact!.field).toBeLessThan(1e10); expect(long.day).toBeGreaterThan(.0009); expect(long.day).toBeLessThan(.02); expect(long.mass / SUN_KG).toBeCloseTo(1.6, 6); expect(short.compact!.field).toBeGreaterThan(1e11); expect(short.day).toBeGreaterThan(.05); expect(none.day).toBe(8); expect(none.compact!.field).toBe(4e12); expect(none.mass).toBeCloseTo(b.mass, -20);
  });
  it('have a field, and a neutron star the turning that goes with it', () => { for (const s of dead) for (const b of stars(s).filter(b => b.gone)) { expect(!!b.compact).toBe(b.gone!.kind !== 'black hole'); if (b.compact?.kind === 'neutron star') { expect(b.day).toBeGreaterThan(.01); expect(b.compact.field).toBeGreaterThan(1e10); } } });
});
describe('moons are worlds', () => {
  const moons = many.flatMap(s => s.bodies.filter(b => b.kind === 'moon').map(b => ({ s, b })));
  it('uses the atmosphere the elements can supply for the surface of a planet or its twin', () => {
    for (const system of many) for (const body of system.bodies) {
      if (!body.mix) continue;
      expect(body.air).toBe(body.mix.pressurePa);
      expect(!!body.mix.climate).toBe(body.make === 'sea');
      if (body.make === 'cloud' || body.make === 'sea') expect(body.air).toBeGreaterThan(2e4);
      if (body.make !== 'sea') expect(body.mix.layers.sea.H).toBe(0);
    }
  });
  it('have air and warmth by the law of planets; seas only where light and tide keep them warm', () => {
    for (const { b } of moons) { if (b.make === 'sea') { expect(b.air).toBeGreaterThan(2e4); expect(b.warmth).toBeGreaterThan(200); expect(b.warmth).toBeLessThan(330); } if (b.air > 2e4) expect(b.mass).toBeGreaterThan(1e22); }
    expect(moons.some(m => (m.b.tide ?? 0) > .5)).toBe(true); console.log('MOONS', moons.length, 'air', moons.filter(m => m.b.air > 2e4 && !m.b.twin).length, 'sea', moons.filter(m => m.b.make === 'sea').map(m => (m.b.mass / EARTH_KG).toFixed(3) + (m.b.twin ? ' twin' : '')).join());
  });
  it('icy ones with air are drawn with it: nitrogen and methane under a haze as deep as their gas, over ground of ice', () => {
    const cold = moons.filter(m => m.b.make === 'ice' && m.b.air > 50 && m.b.air < 2e5 && m.b.warmth < 150); expect(cold.length).toBeGreaterThan(20); let last = [0, 0] as [number, number];
    for (const { s, b } of cold.sort((x, y) => x.b.air / gravity(x.b) - y.b.air / gravity(y.b)).slice(-30)) {
      const f = systemFrame(s, sceneFrame(1), [0, 0, 0]), at = placed(s, f, 0n, null, 32, b.id).spheres.find(q => q.id === b.id)!, from = (radii: number) => placed(s, f, 0n, [at.position[0] + radii * b.radius, at.position[1], at.position[2]], 32, b.id).spheres.find(q => q.id === b.id)!, x = from(5);
      expect(x.air!.pressurePa).toBe(b.air); expect(x.air!.dust.depth).toBeGreaterThan(0); expect(x.air!.dust.depth).toBeLessThanOrEqual(4.5); expect(x.planet).toBeUndefined();
      // It has the ground that the law of ice gives it (engine/worlds/grown.ts), and no other grain, from any distance: how finely it is drawn is asked by its size on the picture.
      expect(x.land!.made).toMatchObject({ grown: 'ice' }); expect(x.land!.close).toBeUndefined(); expect(from(800).land).toEqual(x.land);
      expect(x.air!.dust.depth).toBeGreaterThanOrEqual(.999 * last[1]); last = [b.air, x.air!.dust.depth];
    }
  });
  it('twins turn one face to each other and are both planets', () => {
    const twins = moons.filter(m => m.b.twin); expect(twins.length).toBeGreaterThan(5);
    for (const { s, b } of twins) { const p = s.bodies.find(x => x.id === b.about)!; expect(b.day / periodOf(s, b.id)).toBeCloseTo(1, 4); expect(p.day / b.day).toBeCloseTo(1, 4); expect(b.mass / p.mass).toBeGreaterThan(.29); expect(worldKind(b)).toBeTruthy(); expect(b.orbit!.a).toBeGreaterThan(2.5 * (p.radius + b.radius)); }
  });
});
describe('loose heaps', () => {
  it('turn no faster than their own pull can hold, and few had to be slowed', () => {
    const all = many.flatMap(s => s.bodies.filter(b => b.kind === 'comet' || b.kind === 'dwarf')), least = (b: (typeof all)[number]) => shortestDay(b.mass, b.radius); expect(all.length).toBeGreaterThan(3000);
    for (const b of all) expect(b.day / least(b)).toBeGreaterThan(1 - 1e-5); const slowed = (k: string) => { const l = all.filter(b => b.kind === k); return l.filter(b => b.day / least(b) < 1 + 1e-5).length / l.length; };
    expect(slowed('comet')).toBeGreaterThan(.04); expect(slowed('comet')).toBeLessThan(.12); expect(slowed('dwarf')).toBeLessThan(.05); expect(shortestDay(2250 * 4 / 3 * Math.PI * 1e9, 1e3) / 3600).toBeCloseTo(2.2, 1);
  });
});
describe('its place makes a system', () => {
  it('a crowd of stars takes wide companions and far planets away', () => {
    const at = (crowd: number) => Array.from({ length: 300 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 8, metals: 0, light: 1, crowd })), far = (l: ReturnType<typeof at>) => Math.max(...l.flatMap(s => s.bodies.filter(b => b.kind === 'planet').map(b => b.orbit!.a))) / AU;
    expect(far(at(20))).toBeLessThan(.5 * far(at(8))); expect(Math.max(...at(20).flatMap(s => s.pairs.map(p => p.orbit.a))) / AU).toBeLessThan(1000);
  });
  it('every body has a seed of its own', () => { for (const s of many.slice(0, 300)) { const all = s.bodies.map(b => b.seed!); expect(all.every(Number.isInteger)).toBe(true); expect(new Set(all).size).toBe(all.length); } });
});
