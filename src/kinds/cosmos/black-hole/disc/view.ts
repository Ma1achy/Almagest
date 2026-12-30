import { kiloparsecM, parsecM } from '../../../../core/physics/constants';
import { attemptAsync, failed, succeeded } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { OpenWorld, WorldHost } from '../../../../engine/render/level/open-world';
import { pictureMode } from '../../../../engine/render/picture/mode';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import type { StarHome } from '../../../../engine/render/star-life/level';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import type { HoleRecord } from '../gives';
import type { HoleSpace } from '../../../../engine/render/volume/holes/seen';
import { discRows, type DiscRows } from './seen';
import { heartAddress } from '../heart';
import { profileOf, type Annulus } from './profile';
import { drawJets } from './jets';
import { drawDisc } from './section';

const view = 'black-holes/structure';
interface Reading extends PlaceAsked {
  used: boolean;
  stop?: () => void;
  answer?: Answer<HoleRecord>;
  loading?: true;
  profile?: Answer<Annulus[]>;
  seen?: Answer<DiscRows>;
}
interface Heart extends Cell { home: StarHome; record: HoleRecord; reading: Reading; radiusM: number }

export function heartView(host: WorldHost): OpenWorld {
  const readings = new Map<string, Reading>();
  let changed = false, lit = false;
  function forget(row: Reading) {
    row.stop?.();
    readings.delete(row.address);
  }
  function wake(row: Reading) {
    if (readings.get(row.address) === row) {
      changed = true;
      host.wake();
    }
  }
  const fault = (why: unknown): AnswerFault => ({ kind: 'not-loaded', face: 'hole-records', why: String(why) });
  async function load(row: Reading): Promise<Answer<HoleRecord>> {
    const face = await host.take('hole-records');
    if (!face.ok) return face;
    if (readings.get(row.address) === row) row.stop = face.value.moved?.(moved => {
      if (readings.get(row.address) === row && touches(moved, row.address)) {
        forget(row);
        changed = true;
        host.wake();
      }
    });
    const answer = await face.value.of({ address: row.address, moment: row.moment });
    if (!answer.ok) return answer;
    const record = answer.value.holes.find(hole => hole.address === row.address);
    return record ? succeeded(record) : failed({ kind: 'nothing-there', address: row.address, what: 'a nucleus' });
  }
  const level: WorldLevel<Heart, StarHome> = {
    *here(home, eye) {
      // source: OURS, the disc of the heaviest hole is under two pixels beyond this: the history of a heart is not read for the light picture from farther.
      if (lit && home.distanceM > 1000 * parsecM) return;
      const address = heartAddress(home.address);
      let row = readings.get(address);
      if (!row) {
        const entry: Reading = { address, moment: eye.time, used: true };
        readings.set(address, entry);
        heard(attemptAsync(() => load(entry), fault).then(result => {
          entry.answer = result.ok ? result.value : result;
          wake(entry);
        }), 'Nuclear history at ' + address);
        row = entry;
      }
      row.used = true;
      if (row.answer?.ok) {
        const record = row.answer.value;
        if (record.disc && record.lobes) yield { home, address, record, reading: row,
          radiusM: Math.max(record.lobes.lengthKpc * kiloparsecM, record.gravityRadiusM * record.disc.outerRg) };
      }
    },
    size: ({ home, radiusM }) => ({ distanceM: home.distanceM, radiusM, errorM: 0 }),
    children: () => [],
    flat({ home, record, reading }, eye, out, radiusPx) {
      if (lit) {
        if (!record.disc || !('light' in record)) return;
        if (!reading.seen && !reading.loading) {
          reading.loading = true;
          heard(attemptAsync(() => discRows(record.disc!, reading.moment), fault).then(result => {
            delete reading.loading;
            reading.seen = result.ok ? result.value : result;
            wake(reading);
          }), 'Disc gas at ' + record.address);
        }
        if (!reading.seen?.ok) return;
        const space: HoleSpace = out.spaces[out.space(home.galaxy.frame)]!;
        (space.holes ??= []).push({ address: record.address, atM: [0, 0, 0], gravityRadiusM: record.gravityRadiusM, axis: record.light.axis, ...reading.seen.value });
        return;
      }
      if (radiusPx < 1) return;
      const frame = home.galaxy.frame, unitM = frame.unitPc * parsecM, space = out.space(frame);
      drawJets(out, space, record.lobes!.lengthKpc, record.gravityRadiusM, unitM, home.distanceM, eye.focalPx);
      const disc = record.disc!;
      const discPx = disc.outerRg * record.gravityRadiusM * eye.focalPx / home.distanceM;
      if (discPx < 1) return;
      if (!reading.profile && !reading.loading) {
        reading.loading = true;
        heard(attemptAsync(() => profileOf(disc, record.gravityRadiusM), fault).then(result => {
          delete reading.loading;
          reading.profile = result.ok ? result.value : result;
          wake(reading);
        }), 'Disc temperatures at ' + record.address);
      }
      if (reading.profile?.ok) drawDisc(out, space, reading.profile.value, unitM, discPx);
    },
  };
  return {
    roots: [view],
    begin(request) {
      changed = false;
      lit = !!pictureMode(request.debug.system);
      for (const row of readings.values()) {
        if (!row.used || request.time !== row.moment || !lit && request.debug.system !== view) forget(row);
        row.used = false;
      }
    },
    get late() { return [...readings.values()].filter(row => row.used && (!row.answer || row.loading)).map(row => row.address); },
    get faults() {
      return [...readings.values()].flatMap(row => [row.answer, row.profile, row.seen].flatMap(answer =>
        answer && !answer.ok && answer.error.kind !== 'nothing-there' ? [JSON.stringify(answer.error)] : []));
    },
    about: key => readings.get(key)?.answer,
    news: () => changed,
    levels({ request }): Record<string, WorldLevel<Cell>> { return request.debug.system === view || pictureMode(request.debug.system) ? { [view]: level } : {}; },
  };
}
