import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { eclipticVector, fromSpherical } from '../../../../src/core/physics/frames/sky';
import { add, cross, dot, len, scale, sub, type Vector3 } from '../../../../src/core/math/vec';
import { solarSystemRecord } from '../../../../src/universe/systems/laid/solar';
import { centuries, heliocentric, julian, moon, planet, precess, precession, toHorizontal } from '../../../../src/observe/sky/ephemeris';
import { fromUnixMs, steps } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';
import { orbitAt, orbitAxes, places, turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { outward } from '../../../../src/universe/systems/orbits/outward';

const separationDeg = (a: Vector3, b: Vector3) => Math.atan2(len(cross(a, b)), dot(a, b)) * 180 / Math.PI;

it('keeps one hundred generated systems, places, and turning frames bit for bit', () => {
  const hash = createHash('sha256');
  for (let seed = 1001; seed <= 1100; seed++) {
    const system = makeSystem({ seed, mass: .6 + (seed % 12) / 10, age: .5 + seed % 10, metals: 0 });
    const project = outward(system);
    const frames = [-steps(1e7), 0n, steps(1e7)].map(time =>
      [
        [...places(system, time)].map(([id, position]) => [id, project(position)]),
        system.bodies.map(body => [body.id, turnOf(system, body, time)]),
      ],
    );
    hash.update(JSON.stringify([system, frames]));
  }
  expect(hash.digest('hex')).toBe('a06bbd75ea294873a8d83ddecbd9aac950b2d4127580935e38fad0323701dbce');
});

it('advances the eight JPL fits from the civil clock epoch at five dates between 1950 and 2050', () => {
  const system = solarSystemRecord();
  for (const year of [1950, 1975, 2000, 2026, 2050]) {
    const time = fromUnixMs(Date.UTC(year, 0, 1));
    const positions = places(system, time);
    const referenceTime = centuries(julian(time));
    for (const name of ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const) {
      const id = name[0]!.toUpperCase() + name.slice(1);
      const at = name === 'earth'
        ? add(positions.get(id)!, sub(positions.get('Moon')!, positions.get(id)!), .0123 / 1.0123)
        : positions.get(id)!;
      expect(separationDeg(at, heliocentric(name, referenceTime)), `${id}, ${year}`).toBeLessThan(.001);
      if (name !== 'earth') {
        const apparent = planet(name, referenceTime);
        const direction = fromSpherical(apparent.lonDeg - precession(referenceTime), apparent.latDeg);
        expect(separationDeg(sub(at, positions.get('Earth')!), direction), `${id} from Earth, ${year}`).toBeLessThan(.02);
      }
    }
  }
});

it('places the Galactic north pole and centre in the physical ecliptic frame', () => {
  const project = outward(solarSystemRecord());
  const pole = eclipticVector(fromSpherical(192.85948, 27.12825));
  const centre = eclipticVector(fromSpherical(266.40499, -28.93617));
  expect(separationDeg(project(pole), [0, 0, 1])).toBeLessThan(.0001);
  expect(separationDeg(project(centre), [-1, 0, 0])).toBeLessThan(.0001);
  expect(separationDeg(project([0, 0, 1]), [0, 0, 1])).toBeCloseTo(60.19, 1);

  const system = solarSystemRecord(), earth = system.bodies.find(body => body.id === 'Earth')!;
  const [x, , z] = turnOf(system, earth, 0n), latitudeDeg = 51.5;
  const [equatorial, , north] = fromSpherical(0, latitudeDeg);
  const up = project(add(scale(x, equatorial), z, north));
  const expected = toHorizontal(precess({ raDeg: 192.85948, decDeg: 27.12825 }, centuries(julian(0n))),
    { latDeg: latitudeDeg, lonDeg: 0, heightM: 0 }, julian(0n));
  expect(90 - separationDeg(up, [0, 0, 1])).toBeCloseTo(expected.altDeg, 2);
});

it('uses signed IAU sidereal days about north, with Venus and Uranus retrograde', () => {
  const system = solarSystemRecord();
  // source: NASA Planetary Fact Sheets, sidereal rotation periods in hours; solar Carrington rate and lunar sidereal period.
  const dayHours = { Sun: 609.12, Mercury: 1407.51, Venus: 5832.5, Earth: 23.9345, Moon: 655.72, Mars: 24.6229,
    Jupiter: 9.925, Saturn: 10.656, Uranus: 17.24, Neptune: 15.9663 };
  for (const [id, hours] of Object.entries(dayHours)) {
    const body = system.bodies.find(b => b.id === id)!;
    const [atZero, , pole] = turnOf(system, body, 0n);
    const [later] = turnOf(system, body, steps(Math.abs(body.day) / 4));
    const normal = body.orbit ? orbitAxes(system, body.about, body.orbit)[2] : [0, 0, 1] as Vector3;
    expect(Math.abs(Math.abs(body.day) / 3600 - hours), id).toBeLessThan(.1);
    expect(separationDeg(atZero, later), id).toBeCloseTo(90, 8);
    expect(Math.sign(dot(cross(atZero, later), normal)), id).toBe(id === 'Venus' || id === 'Uranus' ? -1 : 1);
    expect(dot(cross(atZero, later), pole) * Math.sign(body.day), id).toBeGreaterThan(.999999);
  }
});

it('puts Greenwich on its meridian at the civil epoch and gives London its seasonal noon Sun', () => {
  const system = solarSystemRecord(), earth = system.bodies.find(b => b.id === 'Earth')!;
  const [greenwich, , north] = turnOf(system, earth, 0n);
  expect(separationDeg(greenwich, eclipticVector(fromSpherical(100.33, .03)))).toBeLessThan(.1);
  // source: NOAA solar elevation at upper transit, 90° − |latitude − declination|; 2026 equinoxes and solstices (USNO).
  for (const [month, day, elevationDeg] of [[3, 20, 38.5], [6, 21, 61.94], [9, 23, 38.5], [12, 21, 15.06]] as const) {
    const time = fromUnixMs(Date.UTC(2026, month - 1, day, 12));
    const positions = places(system, time);
    const direction = sub(positions.get('Sun')!, positions.get('Earth')!);
    const declinationDeg = 90 - separationDeg(direction, north);
    expect(Math.abs(90 - Math.abs(51.5 - declinationDeg) - elevationDeg), String(month)).toBeLessThan(.3);
  }
});

it('places the Moon in the ecliptic and follows the regression of its node', () => {
  const system = solarSystemRecord(), lunarOrbit = system.bodies.find(b => b.id === 'Moon')!.orbit!;
  for (const year of [1950, 1975, 2000, 2026, 2050]) {
    const time = fromUnixMs(Date.UTC(year, 0, 1)), positions = places(system, time);
    const T = centuries(julian(time)), reference = moon(T);
    const observed = fromSpherical(reference.lonDeg - precession(T), reference.latDeg);
    const relative = sub(positions.get('Moon')!, positions.get('Earth')!);
    expect(separationDeg(relative, observed), String(year)).toBeLessThan(.006);
    expect(Math.abs(len(relative) / 1000 - reference.distance), String(year)).toBeLessThan(1);
  }
  const future = fromUnixMs(Date.UTC(2036, 0, 1));
  const a = orbitAxes(system, 'Earth', lunarOrbit)[2], b = orbitAxes(system, 'Earth', orbitAt(lunarOrbit, future))[2];
  // source: Meeus ch. 47; 18.6-year node cycle and a 5.145° inclination produce near-maximum pole separation after ten years.
  expect(separationDeg(a, b)).toBeCloseTo(10.22, 1);
  expect(separationDeg(a, [0, 0, 1])).toBeCloseTo(5.145, 3);
});

it('puts the 12 August 2026 eclipse over northern Spain', () => {
  // source: NASA Five Millennium Canon of Solar Eclipses, 2026 August 12 total eclipse through northern Spain; Zaragoza near 18:29 UTC.
  const system = solarSystemRecord(), earth = system.bodies.find(b => b.id === 'Earth')!;
  const time = fromUnixMs(Date.UTC(2026, 7, 12, 18, 29));
  const positions = places(system, time), [x, y, z] = turnOf(system, earth, time);
  const [east, north, height] = fromSpherical(-.88, 41.65);
  const site = add(positions.get('Earth')!, add(add(scale(x, east), y, north), z, height), earth.radius);
  const sun = sub(positions.get('Sun')!, site), moon = sub(positions.get('Moon')!, site);
  expect(separationDeg(sun, moon)).toBeLessThan(.04);
  const sunRadius = system.bodies.find(b => b.id === 'Sun')!.radius;
  const moonRadius = system.bodies.find(b => b.id === 'Moon')!.radius;
  const angularSizesDeg = (Math.asin(sunRadius / len(sun)) + Math.asin(moonRadius / len(moon))) * 180 / Math.PI;
  expect(separationDeg(sun, moon)).toBeLessThan(angularSizesDeg);
  expect(separationDeg(sun, sub(site, positions.get('Earth')!))).toBeLessThan(90);
});

it('places the seven new satellites at their hosts and preserves retrograde Triton', () => {
  const system = solarSystemRecord(), positions = places(system, 0n);
  // source: JPL Planetary Satellite Mean Elements, approximate mean distances and sidereal periods.
  const rows = [
    ['Io', 'Jupiter', 421700, 1.769], ['Europa', 'Jupiter', 671034, 3.551], ['Ganymede', 'Jupiter', 1070412, 7.155],
    ['Callisto', 'Jupiter', 1882709, 16.689], ['Titan', 'Saturn', 1221870, 15.945],
    ['Triton', 'Neptune', 354759, 5.877], ['Charon', 'Pluto', 19596, 6.387],
  ] as const;
  for (const [id, host, meanKm, dayLength] of rows) {
    const body = system.bodies.find(b => b.id === id)!;
    const offset = sub(positions.get(id)!, positions.get(host)!);
    const axis = turnOf(system, body, 0n)[0];
    expect(body.about, id).toBe(host);
    expect(body.locked, id).toBe(true);
    expect(Math.abs(len(offset) / 1000 / meanKm - 1), id).toBeLessThan(.03);
    expect(Math.abs(Math.abs(body.day) / 86400 - dayLength), id).toBeLessThan(.002);
    expect(separationDeg(axis, scale(offset, -1)), id).toBeLessThan(4);
    expect(body.orbit!.inc > Math.PI / 2, id).toBe(id === 'Triton');
  }
});

it('includes Pluto, Ceres, Vesta and Halley on heliocentric orbits and passes Halley through its 1986 perihelion', () => {
  const system = solarSystemRecord();
  for (const id of ['Pluto', 'Ceres', 'Vesta', 'Halley']) {
    const body = system.bodies.find(b => b.id === id)!;
    expect(body.about).toBe('Sun');
    expect(body.mass).toBeGreaterThan(0);
    expect(body.radius).toBeGreaterThan(0);
    expect(Math.abs(body.day)).toBeGreaterThan(0);
  }
  const perihelion = fromUnixMs(Date.UTC(1986, 1, 9, 11));
  const comet = places(system, perihelion).get('Halley')!;
  // source: JPL Small-Body Database, 1P/Halley perihelion distance near 0.586 AU.
  expect(len(comet) / 149597870700).toBeCloseTo(.586, 3);
});
