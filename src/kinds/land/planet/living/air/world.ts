import { len } from '../../../../../core/math/vec';
import { heard } from '../../../../../core/workers/spawn';
import { convert } from '../../../../../core/physics/frames/coordinates';
import { attemptAsync, succeeded } from '../../../../../core/result';
import type { OpenWorld, WorldHost } from '../../../../../engine/render/level/open-world';
import type { GroundBody } from '../../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../../engine/render/level/world';
import { spectrumView } from '../../../../../engine/render/light/sky/spectrum';
import type { AirColumnBlock, AirSpace } from '../../../../../engine/render/volume/air/part';
import type { VolumeBlock } from '../../../../../engine/render/picture/volume-store';
import { localEastNorth } from '../../../../../makers/land/weather/math';
import { hasWorkers, work } from '../../../../../engine/run/jobs/index';
import { SECOND, written } from '../../../../../universe/time/clock';
import { sayFault, type Answer, type AnswerFault } from '../../../../../universe/address/faces';
import { placeKey, touches } from '../../../../../universe/address/place-key';
import { DatedReading } from '../../../../../universe/address/readings';
import { cloudsOfGiantShow } from '../../giants/globe/near';
import type { AirKept, AirOptics } from '../../../../../universe/systems/air/gives';
import { airJobs, airSpot, makeAir, type AirRequest, type SolvedAir } from './jobs';

// source: OURS, an air is solved in some fifteen seconds, and in one minute the Sun goes a quarter of a degree over it
const AIR_LASTS = 60n * SECOND;

interface AirOverSpot { readonly solved?: SolvedAir; readonly up: AirRequest['spot']['direction'] }
interface PendingAir {
  readonly address: string;
  used: boolean;
  readonly abort: AbortController;
  readonly reading: DatedReading<AirOverSpot>;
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

  let watched = false;

  function forget(entry: PendingAir) {
    pending.delete(entry.address);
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
    const made = await attemptAsync(async (): Promise<Answer<SolvedAir | undefined>> => {
      const face = await host.take('air');
      if (!face.ok) return face;
      if (!watched) face.value.moved?.(moved => {
        changes++;
        for (const entry of pending.values()) if (touches(moved, entry.address)) entry.reading.renew();
        changed = true;
        host.wake();
      });
      watched = true;
      if (!hasWorkers()) return makeAir(request, host.take);
      const ask = <T>(job: keyof typeof airJobs.jobs, data: object) => work().request<Answer<T>>(airJobs, job, data, 'screen', abort.signal, () => radiusPx);
      const optics = await ask<AirOptics | undefined>('optics', request);
      if (!optics.ok) return optics;
      if (!optics.value) return ask<SolvedAir | undefined>('solve', request);
      if (!entry.column) standFirst(entry, request, radiusPx);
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
      return ask<SolvedAir | undefined>('solve', { ...request, kept: { solved: words, drop: dropLight.value, ...rainLight && { rain: rainLight.value } } satisfies AirKept });
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: 'air', why: address + ' ' + String(why) }));
    const solved = made.ok ? made.value : made;
    return solved.ok ? succeeded({ solved: solved.value, up: request.spot.direction }) : solved;
  }

  function stand(entry: PendingAir, answer: Answer<AirOverSpot>) {
    const { address } = entry, over = answer.ok ? answer.value : undefined, solved = over?.solved;
    if (solved) entry.block = { key: 'air/' + address, revision: ++revision, data: solved.data };
    entry.column = solved && { address, key: entry.block!.key, east: localEastNorth(over!.up).east, up: over!.up, radiusM: solved.radiusM, outerKm: solved.outerKm };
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
      for (const entry of pending.values()) {
        if (!visible || !entry.used) forget(entry);
        entry.used = false;
      }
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
          if (!('own' in body) || !body.own || !body.place || body.ring || body.sphere.albedo === undefined) return;
          const address = placeKey(body.place);
          const eyeM = convert(eye.at, body.own).offset;
          const distanceM = len(eyeM);
          if (distanceM === 0) return;
          const radiusM = body.sphere.radiusM;
          if (body.sphere.planet?.giant && !cloudsOfGiantShow(radiusM, distanceM, eye.focalPx)) return;
          const spot = airSpot(eyeM, radiusM, eye.focalPx);
          let entry = pending.get(address);
          if (!entry) pending.set(address, entry = { address, used: true, abort: new AbortController(), reading: new DatedReading(AIR_LASTS) });
          const spotKey = JSON.stringify(spot), one = entry;
          if (entry.spotKey !== undefined && entry.spotKey !== spotKey) entry.reading.renew();
          entry.spotKey = spotKey;
          entry.reading.at(eye.time, () => solve(one, { address, seed: host.seed, how: host.how, ticks: written(eye.time), spot, revision: changes }, radiusM * eye.focalPx / distanceM),
            answer => { stand(one, answer); });
          entry.used = true;
          yield { address, body, entry };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        flat({ body, entry }, _eye, out) {
          const { own } = body;
          const { answer } = entry.reading;
          if (!own) return;
          if (answer && !answer.ok) {
            const fault = answer.error;
            if (fault.kind !== 'nothing-there' || fault.what !== 'a world for air') tell(sayFault(fault));
            return;
          }
          if (!entry.column || !entry.block) return;
          out.volumes.hold(entry.block);
          const index = out.space(own);
          const space: Partial<AirSpace> = out.spaces[index]!;
          if (space.airColumns) space.airColumns.push(entry.column);
          else {
            const first: AirSpace = { ...out.spaces[index]!, airColumns: [entry.column] };
            out.spaces[index] = first;
          }
        },
      };
      return { ...base, 'planet-air/volume': bodies };
    },
  };
}
