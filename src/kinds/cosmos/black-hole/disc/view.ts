import { kiloparsecM, parsecM } from '../../../../core/physics/constants';
import { attemptAsync, failed, succeeded } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { OpenWorld, WorldHost } from '../../../../engine/render/level/open-world';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import type { StarHome } from '../../../../engine/render/star-life/level';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { readFace, Readings } from '../../../../universe/address/readings';
import { YEAR_STEPS } from '../../../../universe/time/clock';
import type { HoleRecord } from '../gives';
import { heartAddress } from '../heart';
import { profileOf, type Annulus } from './profile';
import { drawJets } from './jets';
import { drawDisc } from './section';

const view = 'black-holes/structure';
// source: OURS, the disc of a nucleus is drawn as rings of its mean flow, which take far longer than a year to change
const NUCLEUS_LASTS = YEAR_STEPS;
interface Profile { answer?: Answer<Annulus[]> }
interface Heart extends Cell { home: StarHome; record: HoleRecord; radiusM: number }

export function heartView(host: WorldHost): OpenWorld {
  let changed = false;
  const wake = () => { changed = true; host.wake(); };
  const fault = (why: unknown): AnswerFault => ({ kind: 'not-loaded', face: 'hole-records', why: String(why) });
  const profiles = new WeakMap<HoleRecord, Profile>();
  const readings = new Readings<HoleRecord>({ face: 'hole-records', lasts: NUCLEUS_LASTS, wake,
    async read(asked, watch) {
      const answer = await readFace(host.take('hole-records'), asked, watch);
      if (!answer.ok) return answer;
      const record = answer.value.holes.find(hole => hole.address === asked.address);
      return record ? succeeded(record) : failed({ kind: 'nothing-there', address: asked.address, what: 'a nucleus' });
    } });
  const drawn = new Map<string, Profile>();
  const level: WorldLevel<Heart, StarHome> = {
    *here(home, eye) {
      const address = heartAddress(home.address);
      const answer = readings.at({ address, moment: eye.time });
      if (answer?.ok) {
        const record = answer.value;
        if (record.disc && record.lobes) yield { home, address, record,
          radiusM: Math.max(record.lobes.lengthKpc * kiloparsecM, record.gravityRadiusM * record.disc.outerRg) };
      }
    },
    size: ({ home, radiusM }) => ({ distanceM: home.distanceM, radiusM, errorM: 0 }),
    children: () => [],
    flat({ home, address, record }, eye, out, radiusPx) {
      if (radiusPx < 1) return;
      const frame = home.galaxy.frame, unitM = frame.unitPc * parsecM, space = out.space(frame);
      drawJets(out, space, record.lobes!.lengthKpc, record.gravityRadiusM, unitM, home.distanceM, eye.focalPx);
      const disc = record.disc!;
      const discPx = disc.outerRg * record.gravityRadiusM * eye.focalPx / home.distanceM;
      if (discPx < 1) return;
      let profile = profiles.get(record);
      if (!profile) {
        const made: Profile = {};
        profiles.set(record, profile = made);
        heard(attemptAsync(() => profileOf(disc, record.gravityRadiusM), fault).then(result => {
          made.answer = result.ok ? result.value : result;
          wake();
        }), 'Disc temperatures at ' + record.address);
      }
      drawn.set(address, profile);
      if (profile.answer?.ok) drawDisc(out, space, profile.answer.value, unitM, discPx);
    },
  };
  return {
    roots: [view],
    begin(request) {
      changed = false;
      drawn.clear();
      readings.begin(request.debug.system === view);
    },
    get late() { return [...readings.late, ...[...drawn].flatMap(([address, { answer }]) => answer ? [] : [address + ' disc'])]; },
    get faults() {
      return [...readings.faults.map(([, why]) => why), ...[...drawn.values()].flatMap(({ answer }) => answer && !answer.ok ? [answer.error] : [])].map(why => JSON.stringify(why));
    },
    about: key => readings.peek(key),
    news: () => changed,
    levels({ request }): Record<string, WorldLevel<Cell>> { return request.debug.system === view ? { [view]: level } : {}; },
  };
}
