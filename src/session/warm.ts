import { faceOf, finestLevel } from '../core/cube';
import type { V3 } from '../core/sunlight';
import type { Jobs, Reason } from '../engine/jobs';
import { work } from '../engine/work';
import type { Sphere } from '../engine/body/scene';
import { surfaceOf } from '../engine/body/system';
import { systemJobs } from '../engine/body/system-work';
import { canMap } from '../kinds/planet/maps/ground';
import { kindOf, mapSoon } from '../kinds/planet/giants/look';
import { wet } from '../kinds/planet/living/record';
import { keyOf } from '../kinds/planet/living/relief';
import type { CloudJob } from '../kinds/planet/living/weather';
import { askLife, climateOf, groundPage, planetPlan, seaOf, tellMap } from '../kinds/planet/requests';
import { sunLike, sunStar } from '../kinds/star/sun';
import { starLight, surfacesOf } from '../kinds/star/star-light';
import { sunLaws } from '../makers/field/sun-rows';
import type { Address } from '../universe/interface';
import { withLife, specIn, type Common } from '../universe/common';
import { edited, type Edits } from '../universe/systems/edit';
import { bodyOf, type StarSystem } from '../universe/systems/record';
import type { SavedSystem } from './star-system';
import type { Universe } from './universe';

type Surface = Pick<Sphere, 'land' | 'planet' | 'radiusM'>;
export type Destination =
  | { sphere: Sphere; record?: StarSystem | null; direction?: V3; columns?: CloudJob }
  | { system: SavedSystem; edits?: Edits; how: Common; body?: string }
  | { universe: Pick<Universe, 'prepareVisit'>; galaxy: Address };
export type Interest = Extract<Reason, 'going' | 'sheet' | 'marked' | 'preview' | 'perhaps'>;

async function terrain(jobs: Jobs, s: Surface, reason: Interest, signal: AbortSignal, direction?: V3, columns?: CloudJob) {
  const { planet, land, radiusM } = s, close = reason === 'sheet' || reason === 'going';
  if (planet?.giant) { await mapSoon(kindOf(planet), radiusM, reason, signal, jobs); return; }
  if (planet) {
    const { globe } = await climateOf(jobs, planet, radiusM, reason, signal);
    if (signal.aborted) return;
    tellMap(jobs, { map: keyOf(planet, radiusM), globe });
  }
  const tasks: Promise<unknown>[] = [];
  if (land && canMap(land) && reason !== 'going') tasks.push(jobs.request(planetPlan, 'ground', { land, radiusM }, reason, signal));
  if (close && planet) {
    if (wet(planet) && planet.waves !== 'off') tasks.push(askLife(jobs, { planet, radiusM, sea: seaOf(planet) }, reason, signal));
    if (columns && planet.clouds !== 'off') tasks.push(askLife(jobs, { planet, radiusM, pages: columns }, reason, signal));
  }
  if (land && close) {
    const faces = Array.from({ length: 6 }, (_, face) =>
      groundPage(jobs, { land, radiusM, face, level: 0, i: 0, j: 0 }, reason, signal));
    tasks.push(Promise.all(faces).then(async () => {
      if (!direction || reason !== 'going') return;
      const { face, u, v } = faceOf(direction);
      for (let level = 1; level <= finestLevel(radiusM); level++) {
        const side = 2 ** level;
        const tile = (x: number) => Math.min(side - 1, Math.floor((x + 1) * side / 2));
        await groundPage(jobs, { land, radiusM, face, level, i: tile(u), j: tile(v) }, reason, signal);
      }
    }));
  }
  await Promise.all(tasks);
}

export async function prepare(jobs: Jobs, address: Destination, reason: Interest, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  if ('galaxy' in address) return address.universe.prepareVisit(address.galaxy, signal);
  if ('system' in address) {
    const { system, edits, how, body } = address;
    const spec = system.star ? specIn(system, how) : system;
    const record = await jobs.request<StarSystem>(systemJobs, 'record', spec, reason, signal);
    if (!body || signal.aborted) return;
    const changed = withLife(edited(record, edits ?? {}), how), b = bodyOf(changed, body);
    if (b && b.kind !== 'star') await terrain(jobs, surfaceOf(changed, b), reason, signal);
    return;
  }
  const { sphere, record, direction, columns } = address;
  if (sunLike(sphere)) {
    if (reason !== 'sheet' && reason !== 'going') return;
    const star = sunStar(sphere);
    const asks = surfacesOf(sunLaws(star), star.logg, 0, sphere.star!.elements);
    await Promise.all(asks.map(a => jobs.request(starLight, 'surface', a, reason, signal)));
    return;
  }
  const body = record && bodyOf(record, sphere.id);
  const s = body && body.kind !== 'star' && !sphere.planet && !sphere.land ? surfaceOf(record, body) : sphere;
  await terrain(jobs, s, reason, signal, direction, columns);
}

export function warm(address: Destination, reason: Interest) {
  const controller = new AbortController();
  const ready = prepare(work(), address, reason, controller.signal);
  return { ready, stop: () => controller.abort() };
}
