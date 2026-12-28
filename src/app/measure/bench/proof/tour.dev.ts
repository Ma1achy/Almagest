import { attempt, broken } from '../../../../core/result';
import { HOME } from '../../../../universe/address/home';
import { keyOf, mpcOf, placeOf } from '../../../../universe/catalogue';
import { AU } from '../../../../universe/systems/record';
import { defaultCosmology } from '../../../../core/physics/cosmology';
import { distanceMpc, homeOf, lightYears, newSky, randomStop, route, sighting, type Stop } from './catalogue.dev';
import { deepEqual, floatBits, matching, requireValue } from './bits.dev';
import { visit, type Visit } from './visit.dev';
import { tables } from './tables.dev';
import { figures } from './figures.dev';

const cosmos = defaultCosmology();

export function catalogue() {
  const origin = placeOf([0, 0, 0]), stops = route(origin);
  const axes = new Set<string>();
  for (const prefix of ['A', 'B', 'C']) {
    const ray = stops.filter(stop => stop.id.startsWith(prefix));
    const distances = ray.map(stop => distanceMpc(origin, stop.center));
    requireValue(ray.length === 10 && distances.every((n, i) => i === 0 || n > distances[i - 1]!), 'Distances on ray ' + prefix);
    requireValue(lightYears(distances[9]!) > 5e10, 'Short ray ' + prefix);
    axes.add(mpcOf(ray[9]!.center).join());
  }
  const far = stops.filter(s => s.id.startsWith('R') && lightYears(distanceMpc(origin, s.center)) > 1e11);
  requireValue(stops[0]?.fixed === HOME && axes.size === 3 && far.length === 4, 'Catalogue route changed');
  requireValue(JSON.stringify(stops) === JSON.stringify(route(origin)), 'Catalogue route did not repeat');
  return { stops: stops.length, rays: axes.size, far: far.length };
}

export function visitStops(home: Stop['center'], cone: Stop): Stop[] {
  const [x, y, z] = mpcOf(home);
  return [{ id: 'HOME', center: home, fixed: HOME }, { id: 'east', center: placeOf([x + 2528, y, z]) },
    randomStop(home, 12_000_000, 0), cone];
}

export async function matchedDigest<T extends object>(name: string, a: T, b: T) {
  const fields: string[] = [];
  matching(name, a, b, (key, expected) => { fields.push(key, expected); });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fields.join('')));
  return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('');
}

export function tour() {
  const first = newSky(false), second = newSky(true), home = homeOf(first);
  const cone = sighting(first, home, false), stops = visitStops(home, cone.stop);
  const seen = new Map<string, Visit>(), digests = new Map<string, string>();
  const failures = new Map<string, string>();
  function initial(name: string) {
    const stop = stops.find(s => s.id === name);
    if (!stop) broken('Missing stop ' + name);
    const result = attempt(() => visit(first, stop, false), cause => ({ kind: 'visit', say: String(cause) }));
    if (result.ok) seen.set(name, result.value);
    else failures.set(name, result.error.say);
  }
  function opened(name: string) {
    const found = seen.get(name);
    if (!found) broken(failures.get(name) ?? 'Visit ' + name + ' first');
    return found;
  }
  async function reopen(name: string) {
    const a = opened(name), b = visit(second, a.stop, true);
    const sha256 = await matchedDigest(name, a, b);
    const distanceLy = lightYears(distanceMpc(home, a.record.place));
    const minimumLy = [0, 8e9, 3.9e13, 3.3e9][stops.indexOf(a.stop)]!;
    requireValue(Object.is(a.heightM, b.heightM) && Number.isFinite(a.heightM), 'Ground height changed');
    requireValue(distanceLy >= minimumLy && a.galaxies.some(r => keyOf(r.address) === keyOf(a.record.address)), 'Galaxy outside the listing');
    requireValue(a.cells[4]!.stars.includes(a.star) && a.star.in[0] >= 6 && a.number.startsWith('UnS '), 'Star outside its cell');
    requireValue(a.system.spec.seed === a.star.seed && a.system.bodies.includes(a.planet) && a.planet.kind === 'planet', 'Planet outside its system');
    if (name === 'HOME') {
      requireValue(a.outside > 0, 'No stars outside their birth cell');
      requireValue(new Set([...seen.values()].map(v => v.star.seed)).size === seen.size, 'The stops lead to the same star');
    }
    if (name === 'CONE') {
      const other = sighting(second, homeOf(second), true);
      await matchedDigest('light cone', cone, other);
      const satellite = cone.records.find(r => r.address.path.length > 1);
      requireValue(satellite, 'Missing satellite');
      const today = second.recordNow(satellite.address, cosmos.etaNowMpc);
      requireValue(!today.ok && today.error.kind === 'merged', 'The satellite should have merged');
      requireValue(lightYears(cone.distanceMpc) > 3.3e9 && cone.counts.galaxies > 0 && cone.seen.eta < cosmos.etaNowMpc && cone.today.eta === cosmos.etaNowMpc, 'Wrong light cone');
      deepEqual(a.record, cone.today);
      deepEqual(cone.seen.galaxy.name, cone.today.galaxy.name);
      requireValue(a.system.bodies.some(body => (body.orbit?.a ?? 0) > .01 * AU) && a.page?.height.length, 'Missing orbit or ground page');
    }
    digests.set(name, sha256);
    return { number: a.number, galaxy: keyOf(a.record.address), galaxies: a.rows.count, distanceLy, starSeed: a.star.seed,
      stars: a.cells.reduce((n, c) => n + c.stars.length, 0), planet: a.planet.id, heightM: a.heightM, heightBits: floatBits(a.heightM), sha256 };
  }
  function evidence() {
    const visits = [opened('HOME'), opened('CONE')];
    requireValue(visits.every(v => digests.has(v.stop.id)), 'Verify HOME and CONE before drawing evidence');
    const sample = { home, cone, visits, digests };
    const rows = tables(sample), plots = figures(sample);
    const keys = Object.keys(plots);
    requireValue(keys.length === 5 && Object.values(plots).every(svg => /^<svg .*<\/svg>\s*$/s.test(svg) && !/NaN|undefined|Infinity/.test(svg)), 'Invalid proof figure');
    requireValue(rows['table.tsv'].includes(floatBits(visits[0]!.heightM)) && plots['scale-5-planet-ground.svg'].includes(floatBits(visits[1]!.heightM)), 'Ground evidence differs');
    const [homeVisit, farVisit] = [opened('HOME'), opened('CONE')];
    requireValue(rows['cone.tsv'].includes(keyOf(cone.seen.address)), 'Missing galaxy in the cone table');
    requireValue(rows['galaxies.tsv'].trim().split('\n').length === 1 + homeVisit.rows.count + farVisit.rows.count, 'Galaxy table count');
    const stars = visits.flatMap(v => v.cells).flatMap(c => c.stars);
    requireValue(rows['stars.tsv'].trim().split('\n').length === stars.length + 1, 'Star table count');
    requireValue(plots['scale-2-galaxies.svg'].includes(keyOf(farVisit.record.address)), 'Missing galaxy in the figure');
    requireValue(plots['scale-3-star-cells.svg'].includes(String(farVisit.star.seed)), 'Missing star in the figure');
    requireValue(plots['scale-4-system.svg'].includes(farVisit.planet.id), 'Missing planet in the figure');
    return { tables: rows, figures: plots };
  }
  return { initial, reopen, evidence };
}
