import { failed } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { Answer, Face, FaceFault, PlaceAsked } from '../../../universe/address/faces';
import { touches } from '../../../universe/address/place-key';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { GroundBody } from '../level/system';
import type { Cell, Eye, WorldLevel } from '../level/world';

interface Visit<T> {
  readonly asked: PlaceAsked;
  reading?: Answer<T>;
}

export function addressedVisits<Made>(host: Pick<WorldHost, 'wake'>, face: Face<Made>) {
  const visits = new Map<string, Visit<Made>>();
  let seen = new Set<string>();
  face.moved?.(moved => {
    for (const address of visits.keys()) if (touches(moved, address)) visits.delete(address);
    host.wake();
  });
  async function open(visit: Visit<Made>) {
    const { asked } = visit;
    const reading = await face.of(asked);
    if (visits.get(asked.address) !== visit) return;
    visit.reading = reading;
    host.wake();
  }
  return {
    at(asked: PlaceAsked): Answer<Made> | undefined {
      const { address, moment } = asked;
      seen.add(address);
      let visit = visits.get(address);
      if (!visit || visit.asked.moment !== moment) {
        visit = { asked };
        visits.set(address, visit);
        heard(open(visit), 'Reading built works at ' + address);
      }
      return visit.reading;
    },
    begin() {
      for (const key of visits.keys()) if (!seen.has(key)) visits.delete(key);
      seen = new Set();
    },
    get late() { return [...seen].filter(address => !visits.get(address)?.reading); },
    get faults() {
      return [...seen].flatMap(address => {
        const read = visits.get(address)?.reading;
        return read && !read.ok && read.error.kind !== 'nothing-there' ? [address + ' ' + answerWords(read.error)] : [];
      });
    },
  };
}

export function atBody<Reading, Made, Context>(
  host: Pick<WorldHost, 'wake'>,
  face: Face<Reading>,
  read: (reading: Reading, asked: PlaceAsked) => Promise<Answer<Made>>,
  context: (made: Made, body: GroundBody) => Context,
  roots: readonly string[],
  levels: (at: (parent: Cell, eye: Eye) => readonly Context[]) => Readonly<Record<string, WorldLevel<Cell>>>,
): OpenWorld {
  const visits = addressedVisits<Made>(host, {
    moved: face.moved?.bind(face),
    async of(asked) {
      const given = await face.of(asked);
      return given.ok ? read(given.value, asked) : given;
    },
  });
  const tree = levels((item, eye) => {
    const body = item as GroundBody;
    const address = body.pictureKey;
    if (!address || !body.own || body.ring || !body.sphere.land) return [];
    const reading = visits.at({ address, moment: eye.time });
    return reading?.ok ? [context(reading.value, body)] : [];
  });
  return { roots, levels: () => tree, begin: visits.begin,
    get late() { return visits.late; }, get faults() { return visits.faults; } };
}

export function bodyFaceFault(error: FaceFault): OpenWorld {
  return { roots: [], faults: [answerWords(error)], levels: () => ({}) };
}

export const noBodyPlan = <T>(plan: Promise<Answer<T>> | undefined, what: string): Promise<Answer<T>> =>
  plan ?? Promise.resolve(failed({ kind: 'part-not-in-yet', what }));
