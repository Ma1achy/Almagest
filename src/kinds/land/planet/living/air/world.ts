import { len } from '../../../../../core/math/vec';
import { convert } from '../../../../../core/physics/frames/coordinates';
import { attemptAsync } from '../../../../../core/result';
import { heard } from '../../../../../core/workers/spawn';
import type { OpenWorld, WorldHost } from '../../../../../engine/render/level/open-world';
import type { GroundBody } from '../../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../../engine/render/level/world';
import { spectrumView } from '../../../../../engine/render/light/sky/spectrum';
import type { AirColumnBlock, AirSpace } from '../../../../../engine/render/volume/air/part';
import type { VolumeBlock } from '../../../../../engine/render/picture/volume-store';
import { localEastNorth } from '../../../../../makers/land/weather/math';
import { hasWorkers, work } from '../../../../../engine/run/jobs/index';
import { jobKey } from '../../../../../engine/run/jobs/queue';
import { written } from '../../../../../universe/time/clock';
import { sayFault, type Answer, type AnswerFault, type PlaceAsked } from '../../../../../universe/address/faces';
import { placeKey, touches } from '../../../../../universe/address/place-key';
import { cloudsOfGiantShow } from '../../giants/globe/near';
import { airJobs, airSpot, makeAir, type AirRequest, type SolvedAir } from './jobs';

interface PendingAir extends PlaceAsked {
  used: boolean;
  stop?: () => void;
  abort: AbortController;
  answer?: Answer<SolvedAir | undefined>;
  spotKey: string;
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

  function forget(entry: PendingAir) {
    pending.delete(entry.address);
    entry.abort.abort();
    entry.stop?.();
  }

  async function load(entry: PendingAir, request: AirRequest, radiusPx: number) {
    const { address, abort } = entry;
    const opened = await attemptAsync(async (): Promise<Answer<SolvedAir | undefined>> => {
      const face = await host.take('air');
      if (!face.ok) return face;
      if (!abort.signal.aborted) entry.stop = face.value.moved?.(moved => {
        if (!abort.signal.aborted && touches(moved, address)) {
          changes++;
          forget(entry);
          changed = true;
          host.wake();
        }
      });
      if (!hasWorkers()) return makeAir(request, host.take);
      return work().request<Answer<SolvedAir | undefined>>(airJobs, 'solve', request, 'screen', abort.signal, () => radiusPx);
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: 'air', why: String(why) }));
    if (abort.signal.aborted) return;
    entry.answer = opened.ok ? opened.value : opened;
    if (entry.answer.ok && entry.answer.value) {
      const { data, radiusM, outerKm } = entry.answer.value;
      const up = request.spot.direction;
      entry.block = { key: 'air/' + address, revision: ++revision, data };
      entry.column = { address, key: entry.block.key, east: localEastNorth(up).east, up, radiusM, outerKm };
    }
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
        if (!visible || !entry.used || request.time !== entry.moment) forget(entry);
        entry.used = false;
      }
    },
    news: request => changed || Boolean(column.news?.(request)),
    get late() {
      const own = [...pending.values()].filter(e => e.used && !e.answer).map(e => e.address);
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
          const request = { address, seed: host.seed, how: host.how, ticks: written(eye.time), spot, revision: changes };
          const spotKey = jobKey(airJobs, 'solve', request);
          let entry = pending.get(address);
          if (entry?.spotKey !== spotKey) {
            if (entry) forget(entry);
            entry = { address, moment: eye.time, used: true, abort: new AbortController(), spotKey };
            pending.set(address, entry);
            heard(load(entry, request, radiusM * eye.focalPx / distanceM), 'Air at ' + address);
          }
          entry.used = true;
          yield { address, body, entry };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        flat({ body, entry }, _eye, out) {
          const { own } = body;
          if (!own || !entry.answer) return;
          if (!entry.answer.ok) {
            const fault = entry.answer.error;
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
