import { convert, type Frame } from '../../../core/physics/frames/coordinates';
import { magnitude, sub } from '../../../core/math/vec';
import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { BareRequest } from '../../../engine/render/frame/choice';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../engine/render/level/open-world';
import { designPlace, type SystemStar } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import { faceOfLived } from '../../../engine/render/star-life/record';
import type { StarLifeFace } from '../../../makers/life/star-life/face';
import { galaxySeed, placeOf } from '../../../universe/address';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import { placeKey, touches } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import type { Moment } from '../../../universe/time/clock';
import { accretionView } from './accretion-view';
import { starRecordFromSphere, type FeedingCompanion, type StarSpace } from './picture/records';

interface PictureStarCell extends Cell {
  readonly frame: Frame;
  readonly sphere: Sphere;
  readonly companion?: FeedingCompanion;
  readonly pictureAddress: string;
  readonly galaxyAddress: string;
  readonly moment: Moment;
}

interface PendingStarLife {
  used: boolean;
  moment: Moment;
  answer?: Answer<StarLifeFace>;
  stop?: () => void;
}

const PICTURE_LEVEL = 'stellar/pictures';
const ACCRETION_LEVEL = 'stellar/accretion';

export function starWorld(host?: WorldHost): OpenWorld {
  const accretion = accretionView();
  const lifePending = new Map<string, PendingStarLife>();
  let imaginedEnabled = false;

  const loadStarLife = async (address: string, entry: PendingStarLife): Promise<void> => {
    if (!host) return;
    const read = await attemptAsync(async (): Promise<Answer<StarLifeFace>> => {
      const face = await host.take('star-life');
      if (!face.ok) return face;
      if (lifePending.get(address) === entry) {
        entry.stop = face.value.moved?.(moved => {
          if (touches(moved, address) && lifePending.get(address) === entry) {
            entry.stop?.();
            lifePending.delete(address);
            host.wake();
          }
        });
      }
      return face.value.of({ address, moment: entry.moment });
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: 'star-life', why: String(why) }));
    if (lifePending.get(address) !== entry) return;
    entry.answer = read.ok ? read.value : read;
    host.wake();
  };

  const starLifeFor = (address: string, moment: Moment): StarLifeFace | undefined => {
    if (!host || !imaginedEnabled) return undefined;
    let entry = lifePending.get(address);
    if (!entry) {
      entry = { used: true, moment };
      lifePending.set(address, entry);
      heard(loadStarLife(address, entry), 'Star life for ' + address);
    }
    entry.used = true;
    return entry.answer?.ok ? entry.answer.value : undefined;
  };

  const pictureLevel: WorldLevel<PictureStarCell> = {
    steady: true,
    *here(parent, eye) {
      if (!('materialize' in parent)) return;
      const systemStar = parent as SystemStar;
      const made = systemStar.materialize();
      if (!made) return;
      const { scene } = made;
      const parentId = scene.frame.parent?.id;
      const galaxy = parentId === eye.frames.scene.id ? eye.address : parentId;
      const parentKey = galaxy && catalogueAddress(galaxy);
      const star = scene.of ?? (parentKey && parentKey.ok && systemStar.chart?.record && eye.seed !== undefined
        ? placeOf(galaxySeed(eye.seed, parentKey.value), systemStar.chart.record.spec.seed, scene.frame.offset)
        : undefined);
      for (const sphere of scene.spheres) {
        if (sphere.albedo !== undefined || sphere.hole) continue;
        const place = galaxy && star ? { galaxy, star, body: sphere.id } : designPlace(scene.frame, sphere);
        const pictureAddress = place ? placeKey(place) : [parent.address, sphere.id].join('/');
        const galaxyAddress = place?.galaxy ?? galaxy ?? scene.frame.id;
        let companion: FeedingCompanion | undefined;
        if (sphere.eats) {
          const giver = scene.spheres.find(other => other.id === sphere.eats!.giver);
          if (giver) {
            companion = {
              id: giver.id,
              positionM: [giver.position[0], giver.position[1], giver.position[2]],
              radiusM: giver.radiusM,
              temperatureK: giver.temperatureK,
            };
          }
        }
        yield {
          address: [parent.address, sphere.id, 'picture'].join('/'),
          frame: scene.frame,
          sphere,
          companion,
          pictureAddress,
          galaxyAddress,
          moment: scene.time,
        };
      }
    },
    size({ sphere, frame, companion, pictureAddress, galaxyAddress, moment }, eye) {
      const distanceM = magnitude(sub(convert(eye.at, frame).offset, sphere.position));
      const record = starRecordFromSphere(sphere, pictureAddress, galaxyAddress, moment, { companion, preserveCepheidBeat: true });
      return { radiusM: record.radiusM * record.reachRadii, distanceM, errorM: 0 };
    },
    children: () => [],
    flat({ sphere, companion, frame, pictureAddress, galaxyAddress, moment }, _, out) {
      const starLife = sphere.life ? imaginedEnabled ? faceOfLived(sphere.life) : undefined : starLifeFor(pictureAddress, moment);
      const record = starRecordFromSphere(sphere, pictureAddress, galaxyAddress, moment, { companion, starLife, preserveCepheidBeat: true });
      const space: StarSpace = out.spaces[out.space(frame)]!;
      (space.stars ??= []).push(record);
    },
  };

  return {
    roots: [ACCRETION_LEVEL, PICTURE_LEVEL],
    begin(request: BareRequest) {
      imaginedEnabled = !!host?.how.imagined;
      for (const [address, entry] of lifePending) {
        if (!imaginedEnabled || !entry.used || request.time !== entry.moment) {
          entry.stop?.();
          lifePending.delete(address);
        } else {
          entry.used = false;
        }
      }
      accretion.begin?.(request);
    },
    levels(ask: WorldAsk): Readonly<Record<string, WorldLevel<Cell>>> {
      const acc = accretion.levels(ask);
      return ask.request.picture ? { ...acc, [PICTURE_LEVEL]: pictureLevel } : acc;
    },
  };
}
