import { describe, expect, it } from 'vitest';
import { apart, byCamera, byEye, lambert, plan, Sky, skyV } from '../../../src/observe/ours';
import { GEAR } from '../../../src/observe/gear';
import { fromUnixMs } from '../../../src/universe/time/clock';
import { AU, DAY, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M, type Body, type StarSystem } from '../../../src/universe/systems/record';

const body = (b: Partial<Body> & Pick<Body, 'id' | 'kind' | 'make' | 'mass' | 'radius'>): Body => ({ name: b.id, about: null, orbit: null, temperature: 0, day: DAY, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 288, air: 0, ...b });
/** Sun, Earth and Moon in round numbers. */
const home = (air = 101325): StarSystem => ({ spec: { seed: 1, mass: 1, age: 4.6, metals: 0 }, pairs: [], belts: [], bodies: [
  body({ id: 'sun', kind: 'star', make: 'star', mass: SUN_KG, radius: SUN_M, temperature: SUN_K, day: 25 * DAY }),
  body({ id: 'earth', kind: 'planet', make: 'sea', mass: EARTH_KG, radius: EARTH_M, about: 'sun', orbit: { a: AU, e: .0167, inc: 0, node: 0, peri: 0, phase: 0 }, tilt: .409, air }),
  body({ id: 'moon', kind: 'moon', make: 'rock', mass: 7.342e22, radius: 1.7374e6, about: 'earth', orbit: { a: 3.844e8, e: .055, inc: .09, node: 0, peri: 0, phase: .1 }, locked: true, day: 27.3 * DAY })] });
const now = fromUnixMs(Date.UTC(2027, 2, 1)), sky = (s = home()) => new Sky(s, now, { world: 'earth', lat: .5, lon: .3, heightM: 100 }, () => .17);
describe('our own sky', () => {
  it('gives Sun and full Moon the light they have, and the Moon its size', () => {
    const k = sky(); let full = 0; for (let t = 0; t < 30 * DAY; t += 7200) { const l = k.lamps(t), sun = l.find(x => x.sun)!, moon = l.find(x => x.id === 'moon')!; expect(sun.v).toBeCloseTo(-26.74, 0); expect(moon.wide).toBeGreaterThan(.45); expect(moon.wide).toBeLessThan(.6); expect(apart(sun, moon) + moon.phaseDeg).toBeCloseTo(180, -1); full = Math.min(full, moon.v); }
    expect(full).toBeGreaterThan(-13.2); expect(full).toBeLessThan(-12.2); expect(lambert(0)).toBeCloseTo(1); expect(lambert(Math.PI)).toBeCloseTo(0);
  });
  it('is dark at night and bright by day with air, and dark all day without', () => {
    const p = plan(sky(), 'moon')!, mid = p.hours[36]!; expect(p.dark).toBeLessThan(p.dawn!); expect(p.hours[0]!.sunAlt).toBeGreaterThan(-4); expect(mid.sunAlt).toBeLessThan(-30); expect((p.hours.at(-1)!.t - p.hours[0]!.t) / 3600).toBeGreaterThan(9); expect((p.hours.at(-1)!.t - p.hours[0]!.t) / 3600).toBeLessThan(15);
    const k = sky(), at = { id: '', name: '', altDeg: 60, azDeg: 0, v: 0, wide: 0, sun: false, phaseDeg: 0, kelvin: 0 }, noon = p.hours[36]!.t + DAY / 2; let darkest = 0; for (let d = 0; d < 28; d++) darkest = Math.max(darkest, skyV(k.at(mid.t + d * DAY).night, at)); expect(darkest).toBeGreaterThan(20.8); expect(darkest).toBeLessThan(22.5); expect(skyV(k.at(noon).night, at)).toBeLessThan(7);
    expect(skyV(sky(home(0)).at(noon).night, at)).toBeGreaterThan(20);
  });
  it('says what an eye sees and what a camera gets, and that more time gets more', () => {
    const k = sky(), p = plan(k, 'moon')!; expect(p.best).toBeDefined(); const { night, lamps } = k.at(p.best!), moon = lamps.find(l => l.id === 'moon')!; expect(moon.altDeg).toBeGreaterThan(5); expect(byEye(night, moon)).toBe('Seen'); expect(byEye(night, { ...moon, v: 9, wide: 0 })).toBe('Too faint'); expect(byEye(night, { ...moon, altDeg: -20 })).toBe('Below the horizon');
    const one = byCamera(k, p.best!, 'moon', GEAR.camera50, { seconds: 1, count: 1 })!, many = byCamera(k, p.best!, 'moon', GEAR.camera50, { seconds: 1, count: 16 })!; expect(one[0]).toBeLessThanOrEqual(one[1]); expect(many[0] / one[0]).toBeCloseTo(4, 1);
  });
  it('has no night where the sun stands still', () => { const s = home(); s.bodies[1]!.locked = true; expect(plan(sky(s), 'moon')).toBeNull(); });
});
