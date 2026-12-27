import type { V3 } from '../core/sunlight';
import { hasWorkers } from '../engine/work';
import { heard } from '../core/spawn';
import { galaxyKey, isAddress, type Where } from '../names/where';
import { specOf } from '../search/find';
import { galaxyOf } from '../session/galaxy-scene';
import { warm, type Destination, type Interest } from '../session/warm';
import type { Engine } from './engine';
import type { Row, Form, Sign } from './rows';

export function savedStar(e: Engine, w: Where) {
  const star = w.star!;
  const saved = { ...specOf(star), at: star.at, ...star.in && { in: star.in }, star: true };
  return isAddress(w.galaxy) && galaxyKey(w.galaxy) !== galaxyKey(galaxyOf(e.session))
    ? saved : e.session.starSystem.withElements(saved);
}

const visits = new WeakMap<Engine, Map<Interest, { key: string; stop(): void }>>();
export function forgetWarm(e: Engine, reason?: Interest) {
  const active = visits.get(e);
  if (!active) return;
  for (const [why, request] of active) if (!reason || why === reason) {
    request.stop(); active.delete(why);
  }
}

function show(e: Engine, address: Destination | undefined, reason: Interest) {
  if (!hasWorkers()) return;
  const requests = visits.get(e) ?? new Map();
  visits.set(e, requests);
  const old = requests.get(reason);
  if (!address) return forgetWarm(e, reason);
  const key = JSON.stringify('galaxy' in address ? address.galaxy : 'sphere' in address
    ? [address.sphere.id, address.sphere.radiusM, address.sphere.star?.seed, address.sphere.star?.elements, address.sphere.temperatureK, address.sphere.star?.gravity, address.sphere.planet, address.sphere.land, address.direction, address.record?.spec.seed]
    : address);
  if (old?.key === key) return;
  const request = warm(address, reason);
  requests.set(reason, { key, stop: request.stop });
  old?.stop();
  heard(request.ready, 'Could not prepare the destination');
}

export function warmBody(e: Engine, id: string | undefined, reason: Interest, direction?: V3) {
  const sphere = id && e.sphere(id);
  show(e, sphere ? { sphere, record: e.record, direction } : undefined, reason);
}

export function warmRow(e: Engine, row?: Row) {
  const w = row?.where, universe = e.session.universe;
  if (w?.star) show(e, { system: savedStar(e, w), edits: e.session.changes.systemEdits(w.galaxy, w.star), how: e.laws, body: w.body }, 'preview');
  else if (w && isAddress(w.galaxy) && universe?.ready) show(e, { universe, galaxy: w.galaxy }, 'preview');
  else warmBody(e, row?.goal, 'preview');
}

export function hitSign(kind: string, star: boolean, forms: Record<string, Form>, ringed?: boolean): Sign {
  return star ? /dwarf|star/.test(kind) ? { kind: 'star', heat: kind } : { kind: /moon/.test(kind) ? 'moon' : /gas|hot giant/.test(kind) ? 'giant' : /ice giant/.test(kind) ? 'neptune' : /ocean/.test(kind) ? 'sea' : /ice/.test(kind) ? 'ice' : /lava/.test(kind) ? 'lava' : /comet/.test(kind) ? 'comet' : 'rock', ...ringed ? { ring: true } : {} } : { kind: 'galaxy', form: forms[kind.replace(/ galaxy$/, '')] ?? forms.spiral! };
}
