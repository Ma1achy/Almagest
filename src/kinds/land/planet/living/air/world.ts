import { heard } from '../../../../../core/workers/spawn';
import { alongAxes } from '../../../../../makers/land/planet-sites/land/ground/datum-radius';
import { toBall } from '../../../../../makers/cosmos/strange/radius';
import { len, unit, type Vector3 } from '../../../../../core/math/vec';
import { convert } from '../../../../../core/physics/frames/coordinates';
import { attemptAsync, succeeded } from '../../../../../core/result';
import { mark } from '../../../../../core/tape/start';
import { discRadiusPx, inSteps } from '../../../../../engine/render/level/disc';
import type { OpenWorld, WorldHost } from '../../../../../engine/render/level/open-world';
import type { GroundBody } from '../../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../../engine/render/level/world';
import { spectrumView } from '../../../../../engine/render/light/sky/spectrum';
import type { AirColumnBlock, AirSpace } from '../../../../../engine/render/volume/air/part';
import type { VolumeBlock } from '../../../../../engine/render/picture/volume-store';
import { localEastNorth } from '../../../../../makers/land/weather/math';
import { Arrival } from '../../../../../engine/run/level/gives-way';
import { rest } from '../../../../../core/memory/rested';
import { hasWorkers, work } from '../../../../../engine/run/jobs/index';
import { SECOND, written } from '../../../../../universe/time/clock';
import { sayFault, type Answer, type AnswerFault } from '../../../../../universe/address/faces';
import { placeKey, touches } from '../../../../../universe/address/place-key';
import { DatedReading } from '../../../../../universe/address/readings';
import { cloudsOfGiantShow } from '../../giants/globe/near';
import type { AirKept, AirOptics } from '../../../../../universe/systems/air/gives';
import { airJobs, airSpot, isWhole, makeAir, wholeSpot, type AirRequest, type SolvedAir } from './jobs';

// source: OURS, an air is solved in some fifteen seconds, and in one minute the Sun goes a quarter of a degree over it
const AIR_LASTS = 60n * SECOND;
// source: ESTIMATE, the airs of a system that the eye has turned from
const MOST_RESTED = 8;

interface AirOverSpot { readonly solved?: SolvedAir; readonly up: AirRequest['spot']['direction'] }
interface PendingAir {
  readonly address: string;
  used: boolean;
  readonly abort: AbortController;
  readonly reading: DatedReading<AirOverSpot>;
  readonly toBall?: Vector3;
  readonly arrival: Arrival;
  stepPx?: number;
  spotKey?: string;
  column?: AirColumnBlock;
  block?: VolumeBlock;
}

interface AirBodyCell extends Cell {
  readonly body: GroundBody;
  readonly entry: PendingAir;
}

export function airWorld(host: WorldHost): OpenWorld {
  const column = spectrumView(host, 'air', 'planet-air');
  const pending = new Map<string, PendingAir>();
  const faults = new Set<string>();
  const tell = (message: string) => { faults.add(message); };
  let changed = false;
  let revision = 0, changes = 0;

  const watched = new Set<object>();

  function forget(entry: PendingAir) {
    entry.abort.abort();
    entry.reading.clear();
  }

  function standFirst(entry: PendingAir, request: AirRequest, radiusPx: number) {
    const { signal } = entry.abort;
    heard(work().request<Answer<SolvedAir | undefined>>(airJobs, 'first', { ...request, first: true }, 'screen', signal, () => radiusPx).then(made => {
      if (made.ok && !entry.reading.answer && !signal.aborted) stand(entry, succeeded({ solved: made.value, up: request.spot.direction }));
    }), 'The first air at ' + entry.address);
  }

  async function solve(entry: PendingAir, request: AirRequest, radiusPx: number): Promise<Answer<AirOverSpot>> {
    const { address, abort } = entry;
    mark('air asked');
    const made = await attemptAsync(async (): Promise<Answer<SolvedAir | undefined>> => {
      const face = await host.take(request.whole ? 'mean-air' : 'air');
      if (!face.ok) return face;
      if (!watched.has(face.value)) face.value.moved?.(moved => {
        changes++;
        for (const entry of pending.values()) if (touches(moved, entry.address)) entry.reading.renew();
        changed = true;
        host.wake();
      });
      watched.add(face.value);
      if (!hasWorkers()) return makeAir(request, host.take);
      const store = await host.take('changes');
      if (!store.ok) return store;
      const made = await store.value.of({ address, moment: 0n });
      if (!made.ok) return made;
      const named = { ...request, changes: made.value.state };
      const ask = <T>(job: keyof typeof airJobs.jobs, data: object) => work().request<Answer<T>>(airJobs, job, data, 'screen', abort.signal, () => radiusPx);
      const optics = await ask<AirOptics | undefined>('optics', named);
      if (!optics.ok) return optics;
      if (!optics.value) return ask<SolvedAir | undefined>('solve', named);
      if (!entry.column) standFirst(entry, named, radiusPx);
      const { solves, drop, rain } = optics.value;
      const [dropLight, rainLight, ...solved] = await Promise.all([ask<Float32Array>('phase', drop), rain && ask<Float32Array>('phase', rain),
        ...solves.map(({ ask: { profile, radiusRad } }) => ask<Float32Array>('keep', { profile, radiusRad }))]);
      if (!dropLight.ok) return dropLight;
      if (rainLight && !rainLight.ok) return rainLight;
      const words: { words: Float32Array; share: number }[] = [];
      for (const [i, one] of solved.entries()) {
        if (!one.ok) return one;
        words.push({ words: one.value, share: solves[i]!.share });
      }
      return ask<SolvedAir | undefined>('solve', { ...named, kept: { solved: words, drop: dropLight.value, ...rainLight && { rain: rainLight.value } } satisfies AirKept });
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: 'air', why: address + ' ' + String(why) }));
    const solved = made.ok ? made.value : made;
    return solved.ok ? succeeded({ solved: solved.value, up: request.spot.direction }) : solved;
  }

  function stand(entry: PendingAir, answer = entry.reading.answer) {
    const { address, toBall } = entry, over = answer?.ok ? answer.value : undefined, solved = over?.solved, up = over && unit(alongAxes([...over.up], toBall));
    if (solved) entry.block = { key: 'air/' + address, revision: ++revision, data: solved.data };
    if (solved) mark('air solved');
    entry.column = solved && { address, key: entry.block!.key, toBall, east: localEastNorth(up!).east, up: up!, radiusM: solved.radiusM, outerKm: solved.outerKm };
    changed = true;
    host.wake();
  }

  return {
    roots: [...column.roots, 'planet-air/volume'],
    begin(request) {
      column.begin?.(request);
      changed = false;
      faults.clear();
      const visible = Boolean(request.pictureBands);
      for (const [address, entry] of pending) if (!visible || !entry.used && entry.reading.answer?.ok === false) {
        forget(entry);
        pending.delete(address);
      }
      rest(pending, { most: MOST_RESTED, drop: forget });
    },
    news: request => changed || Boolean(column.news?.(request)),
    get late() {
      const own = [...pending.values()].filter(e => e.used && e.reading.late).map(e => e.address);
      return [...(column.late ?? []), ...own];
    },
    get faults() { return [...(column.faults ?? []), ...faults]; },
    get held() { return { column: column.held, pending }; },
    about: key => column.about?.(key),
    drawView: (out, view, request) => column.drawView?.(out, view, request),
    levels(context): Record<string, WorldLevel<Cell>> {
      const base = column.levels(context);
      if (!context.request.pictureBands) return base;
      const bodies: WorldLevel<AirBodyCell, GroundBody> = {
        *here(body, eye) {
          if (!('own' in body) || !body.own || !body.place || body.ring || body.sphere.albedo === undefined || body.sphere.airless) return;
          const address = placeKey(body.place);
          const ball = toBall(body.sphere), eyeM = alongAxes([...convert(eye.at, body.own).offset], ball);
          const distanceM = len(eyeM);
          if (distanceM === 0) return;
          const radiusM = body.sphere.radiusM;
          if (body.sphere.planet?.giant && !cloudsOfGiantShow(radiusM, distanceM, eye.focalPx)) return;
          let entry = pending.get(address);
          const stepPx = inSteps(discRadiusPx(radiusM, distanceM, eye.focalPx), entry?.stepPx), whole = !body.sphere.planet?.giant && isWhole(stepPx);
          const over = airSpot(eyeM, radiusM, eye.focalPx);
          const spot = whole ? wholeSpot(radiusM) : ball ? { ...over, direction: unit(alongAxes(over.direction, [1 / ball[0], 1 / ball[1], 1 / ball[2]])) } : over;
          if (!entry) pending.set(address, entry = { address, toBall: ball, used: true, abort: new AbortController(), reading: new DatedReading(AIR_LASTS), arrival: new Arrival() });
          entry.stepPx = stepPx;
          const spotKey = JSON.stringify(spot), one = entry;
          if (entry.spotKey !== undefined && entry.spotKey !== spotKey) entry.reading.renew();
          entry.spotKey = spotKey;
          entry.reading.at(eye.time, () => solve(one, { address, seed: host.seed, how: host.how, ticks: written(eye.time), spot, ...whole && { whole }, revision: changes }, radiusM * eye.focalPx / distanceM),
            () => { stand(one); });
          entry.used = true;
          yield { address, body, entry };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        flat({ body, entry }, _eye, out) {
          const { own } = body;
          const { answer, fault: lost } = entry.reading, shown = entry.arrival.step(!!entry.column, context.request.passing?.ofLight);
          if (!own) return;
          if (answer && !answer.ok) {
            const fault = answer.error;
            if (fault.kind !== 'nothing-there' || fault.what !== 'a world for air') tell(sayFault(fault));
            return;
          }
          if (lost) tell(sayFault(lost));
          if (!entry.column || !entry.block) return;
          const column = { ...entry.column, shown };
          out.volumes.hold(entry.block);
          const index = out.space(own);
          const space: Partial<AirSpace> = out.spaces[index]!;
          if (space.airColumns) space.airColumns.push(column);
          else {
            const first: AirSpace = { ...out.spaces[index]!, airColumns: [column] };
            out.spaces[index] = first;
          }
        },
      };
      return { ...base, 'planet-air/volume': bodies };
    },
  };
}
