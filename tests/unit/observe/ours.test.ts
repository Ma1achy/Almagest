import { describe, expect, it } from 'vitest';
import { apart, byCamera, byEye, lambert, plan, Sky, skyV } from '../../../src/observe/ours';
import { GEAR } from '../../../src/observe/gear';
import { usualHaze } from '../../../src/observe/sky/air';
import { night } from '../../../src/observe/sky/night';
import type { SkyModel } from '../../../src/observe/sky/world';
import { fromUnixMs } from '../../../src/universe/time/clock';
import { AU, DAY, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M, type Body, type StarSystem } from '../../../src/universe/systems/record';
import { valueOf } from '../names/value';

const body = (b: Partial<Body> & Pick<Body, 'id' | 'kind' | 'make' | 'mass' | 'radius'>): Body => ({ name: b.id, about: null, orbit: null, temperature: 0, day: DAY, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 288, air: 0, ...b });
const home = (air = 101325): StarSystem => ({ spec: { seed: 1, mass: 1, age: 4.6, metals: 0 }, pairs: [], belts: [], bodies: [
  body({ id: 'sun', kind: 'star', make: 'star', mass: SUN_KG, radius: SUN_M, temperature: SUN_K, day: 25 * DAY }),
  body({ id: 'earth', kind: 'planet', make: 'sea', mass: EARTH_KG, radius: EARTH_M, about: 'sun', orbit: { a: AU, e: .0167, inc: 0, node: 0, peri: 0, phase: 0 }, tilt: .409, air }),
  body({ id: 'moon', kind: 'moon', make: 'rock', mass: 7.342e22, radius: 1.7374e6, about: 'earth', orbit: { a: 3.844e8, e: .055, inc: .09, node: 0, peri: 0, phase: .1 }, locked: true, day: 27.3 * DAY })] });
const earthComparison: SkyModel = ({ sun, moon, pressurePa, heightM, haze }) => {
  const air = pressurePa / 101325;
  const equivalentHeightM = air > 0 ? -7996 * Math.log(air) : 120000;
  const full = moon ? moon.v + 2.5 * Math.log10(Math.max(1e-6, lambert(moon.phaseDeg * Math.PI / 180))) : 99;
  return night({
    place: { latDeg: 0, lonDeg: 0, heightM: equivalentHeightM }, jd: 2461400,
    air: { heightM: equivalentHeightM, haze: air > 0 ? usualHaze(heightM) * haze : 0 },
    ours: { sun: sun!, moon: moon ? { ...moon, lit: (1 + Math.cos(moon.phaseDeg * Math.PI / 180)) / 2 } : null,
      moonGain: moon ? 10 ** (-.4 * (full + 12.74)) : 0, air, stars: [60, 45],
      from: h => ({ sunDeg: apart(h, sun!), planeDeg: 0 }) },
  });
};
const now = fromUnixMs(Date.UTC(2027, 2, 1)), sky = (s = home()) => new Sky(s, now, { world: 'earth', lat: .5, lon: .3, heightM: 100 }, () => .17, earthComparison);
describe('our own sky', () => {
  it('opens a starless drifter without borrowing Earth’s sky', () => {
    const s = home();
    const drifter = body({ id: 'D1', kind: 'planet', make: 'rock', mass: EARTH_KG, radius: EARTH_M, air: 101325 });
    const { lamps, night } = new Sky({ ...s, bodies: [drifter] }, now, { world: 'D1', lat: 0, lon: 0, heightM: 0 }).at(0);
    expect(lamps).toEqual([]);
    expect(night).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet', what: expect.stringContaining('atmospheric column') } });
  });
  it('keeps a star’s position without assigning Earth’s sky to its world', () => {
    const world = new Sky(home(), now, { world: 'earth', lat: .5, lon: .3, heightM: 100 });
    const { night, lamps } = world.at(0);
    expect(lamps.some(lamp => lamp.sun)).toBe(true);
    expect(night).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet', what: expect.stringContaining('galactic background') } });
    expect(byCamera(world, 0, 'moon', GEAR.camera50, { seconds: 1, count: 1 })).toEqual(night);
    expect(plan(world, 'moon')).toEqual(night);
  });
  it('gives Sun and full Moon the light they have, and the Moon its size', () => {
    const k = sky(); let full = 0; for (let t = 0; t < 30 * DAY; t += 7200) { const l = k.lamps(t), sun = l.find(x => x.sun)!, moon = l.find(x => x.id === 'moon')!; expect(sun.v).toBeCloseTo(-26.74, 0); expect(moon.wide).toBeGreaterThan(.45); expect(moon.wide).toBeLessThan(.6); expect(apart(sun, moon) + moon.phaseDeg).toBeCloseTo(180, -1); full = Math.min(full, moon.v); }
    expect(full).toBeGreaterThan(-13.2); expect(full).toBeLessThan(-12.2); expect(lambert(0)).toBeCloseTo(1); expect(lambert(Math.PI)).toBeCloseTo(0);
  });
  it('is dark at night and bright by day with air, and dark all day without', () => {
    const p = valueOf(plan(sky(), 'moon'))!, mid = p.hours[36]!; expect(p.dark).toBeLessThan(p.dawn!); expect(p.hours[0]!.sunAlt).toBeGreaterThan(-4); expect(mid.sunAlt).toBeLessThan(-30); expect((p.hours.at(-1)!.t - p.hours[0]!.t) / 3600).toBeGreaterThan(9); expect((p.hours.at(-1)!.t - p.hours[0]!.t) / 3600).toBeLessThan(15);
    const k = sky(), at = { id: '', name: '', altDeg: 60, azDeg: 0, v: 0, wide: 0, sun: false, phaseDeg: 0, kelvin: 0 }, noon = p.hours[36]!.t + DAY / 2; let darkest = 0; for (let d = 0; d < 28; d++) darkest = Math.max(darkest, skyV(valueOf(k.at(mid.t + d * DAY).night), at)); expect(darkest).toBeGreaterThan(20.8); expect(darkest).toBeLessThan(22.5); expect(skyV(valueOf(k.at(noon).night), at)).toBeLessThan(7);
    expect(skyV(valueOf(sky(home(0)).at(noon).night), at)).toBeGreaterThan(20);
  });
  it('says what an eye sees and what a camera gets, and that more time gets more', () => {
    const k = sky(), p = valueOf(plan(k, 'moon'))!; expect(p.best).toBeDefined(); const at = k.at(p.best!), night = valueOf(at.night), moon = at.lamps.find(l => l.id === 'moon')!; expect(moon.altDeg).toBeGreaterThan(5); expect(byEye(night, moon)).toBe('Seen'); expect(byEye(night, { ...moon, v: 9, wide: 0 })).toBe('Too faint'); expect(byEye(night, { ...moon, altDeg: -20 })).toBe('Below the horizon');
    const one = valueOf(byCamera(k, p.best!, 'moon', GEAR.camera50, { seconds: 1, count: 1 }))!, many = valueOf(byCamera(k, p.best!, 'moon', GEAR.camera50, { seconds: 1, count: 16 }))!; expect(one[0]).toBeLessThanOrEqual(one[1]); expect(many[0] / one[0]).toBeCloseTo(4, 1);
  });
  it('has no night where the sun stands still', () => { const s = home(); s.bodies[1]!.locked = true; expect(valueOf(plan(sky(s), 'moon'))).toBeNull(); });
});
