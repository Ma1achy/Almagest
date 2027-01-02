import { levelUp, placedOver, type Figured } from '../../../land/planet-sites/land/ground/datum-radius';
import { len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { failed } from '../../../../core/result';
import type { Answer, PlaceAsked, Spot } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import type { LocalLamps, SourceFilter } from '../gives';
import type { AirWindowsRecord, Vec3 } from '../records';
import { lightAnswer } from './answer';
import type { orbitSources } from './orbits';
import { sourcesForPlace } from './place';
import type { CandidateLightSource, PlaceSourcesReading } from './records';

type Position = CandidateLightSource['positionAt'];
const position = (at: Position, time: Moment) => typeof at === 'function' ? at(time) : at;

export function localSources(asked: PlaceAsked, world: Figured, local: (v: Vec3) => Vector3,
  orbit: ReturnType<typeof orbitSources>, airAbove: AirWindowsRecord | undefined,
  spot: Spot, band: PlaceSourcesReading['band'], lamps: LocalLamps, filter?: SourceFilter): Answer<PlaceSourcesReading> {
  const { direction, heightM = 0, cellM } = spot;
  if (!(len(direction) > 0 && Number.isFinite(len(direction)) && cellM > 0 && Number.isFinite(cellM) && Number.isFinite(heightM)))
    return failed({ kind: 'outside-law', law: 'Light', says: 'Give a direction, height and positive cell width in metres.' });
  const host = orbit.candidates.find(c => c.id === orbit.observerId);
  if (!host) return failed({ kind: 'nothing-there', address: asked.address, what: 'lamp reference body' });
  const inFrame = (at: Position) => (t: Moment) => local(sub(position(at, t), position(host.positionAt, t)));
  const candidates: CandidateLightSource[] = [];
  for (const source of [...orbit.candidates, ...lamps.systemCandidates ?? []]) {
    if (source === host) continue;
    candidates.push({ ...source, positionAt: inFrame(source.positionAt), sunDir: source.sunDir && local(source.sunDir) });
  }
  const reflectors = orbit.reflectors.map(via => ({ ...via, positionAt: inFrame(via.positionAt) }));
  // source: OURS, a ball of the mean radius that touches the level under the place hides what the figure hides from there, and a round world is that ball itself
  const way = unit(direction), up = levelUp(world, way), { radiusM } = world, positionM = placedOver(world, way, heightM);
  const middleM: Vector3 = world.land?.datum ? sub(positionM, scale(up, radiusM + heightM)) : [0, 0, 0];
  return lightAnswer(sourcesForPlace({
    moment: asked.moment, band, airAbove, observerNormal: up, observerBodyCenterM: middleM,
    observerPositionM: positionM,
    candidates: [...candidates, ...lamps.candidates ?? []], reflectors: [...reflectors, ...lamps.reflectors ?? []],
    contact: lamps.contact, sample: lamps.sample, excludeIds: lamps.excludeIds,
    onlyAddresses: filter?.onlyAddresses, includeEchoes: filter?.includeEchoes,
    occluders: [{ id: asked.address, positionM: middleM, radiusM }, ...lamps.occluders ?? []],
  }));
}
