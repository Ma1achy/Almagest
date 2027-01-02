import { failed } from '../../../core/result';
import type { Answer, Face, FaceFault, PlaceAsked } from '../../../universe/address/faces';
import { Readings, type ReadingLaw } from '../../../universe/address/readings';
import { SECOND, type Moment } from '../../../universe/time/clock';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { GroundBody } from '../level/system';
import type { Cell, Eye, WorldLevel } from '../level/world';

// source: ESTIMATE, a town, a road or a machine gains nothing in a day that can be seen from the next street
const WORKS_LAST: Moment = 86400n * SECOND;

export function addressedVisits<Made>(host: Pick<WorldHost, 'wake'>, face: string, read: ReadingLaw<Made>['read']) {
  const readings = new Readings<Made>({ face, lasts: WORKS_LAST, read, wake: () => host.wake() });
  return {
    at: (asked: PlaceAsked) => readings.at(asked),
    begin: (shown?: boolean) => readings.begin(shown),
    get late() { return readings.late; },
    get faults() { return readings.faults.map(([address, fault]) => address + ' ' + answerWords(fault)); },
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
  const visits = addressedVisits<Made>(host, roots[0]!, async (asked, watch) => {
    watch(face);
    const given = await face.of(asked);
    return given.ok ? read(given.value, asked) : given;
  });
  const tree = levels((item, eye) => {
    const body = item as GroundBody;
    const address = body.pictureKey;
    if (!address || !body.own || body.ring || !body.sphere.land) return [];
    const reading = visits.at({ address, moment: eye.time });
    return reading?.ok ? [context(reading.value, body)] : [];
  });
  return { roots, levels: () => tree, begin: () => visits.begin(),
    get late() { return visits.late; }, get faults() { return visits.faults; } };
}

export function bodyFaceFault(error: FaceFault): OpenWorld {
  return { roots: [], faults: [answerWords(error)], levels: () => ({}) };
}

export const noBodyPlan = <T>(plan: Promise<Answer<T>> | undefined, what: string): Promise<Answer<T>> =>
  plan ?? Promise.resolve(failed({ kind: 'part-not-in-yet', what }));
