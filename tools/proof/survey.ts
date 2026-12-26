import { homeOf, newSky, route, sighting } from './catalogue';
import { visit, type Visit } from './visit';
import { compare } from './check';

export function survey() {
  const first = newSky(false), second = newSky(true);
  const home = homeOf(first), stops = route(home);
  const cone = sighting(first, home, false);
  stops.push(cone.stop);
  const stored = new Map<string, Visit>();
  const digests = new Map<string, string>();
  for (const stop of stops) {
    const result = visit(first, stop, false);
    stored.set(stop.id, result);
    console.log(stop.id, result.galaxies.length, 'galaxies', result.cells[4]!.stars.length, 'stars', result.planet.id, result.heightM, 'm');
  }
  first.forget(true);
  for (const stop of [...stops].reverse()) {
    const result = visit(second, stop, true);
    digests.set(stop.id, compare(stop.id, stored.get(stop.id)!, result));
    console.log(stop.id, 'matched');
  }
  const other = sighting(second, homeOf(second), true);
  compare('HOME light cone', cone, other);
  return { home, cone, visits: [...stored.values()], digests };
}
