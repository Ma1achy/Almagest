import { convert, type Frame } from '../../../core/physics/frames/coordinates';
import { magnitude, sub } from '../../../core/math/vec';
import type { BareRequest } from '../../../engine/render/frame/choice';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../engine/render/level/open-world';
import { designPlace, galaxyOfSystem, starOfSystem, type SystemStar } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import { faceOfLived, STAR_LIFE_LASTS } from '../../../engine/render/star-life/record';
import type { StarLifeFace } from '../../../makers/life/star-life/face';
import { placeKey } from '../../../universe/address/place-key';
import { readFace, Readings } from '../../../universe/address/readings';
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

const PICTURE_LEVEL = 'stellar/pictures';
const ACCRETION_LEVEL = 'stellar/accretion';

export function starWorld(host?: WorldHost): OpenWorld {
  const accretion = accretionView();
  let imaginedEnabled = false;
  const lives = new Readings<StarLifeFace>({ face: 'star-life', lasts: STAR_LIFE_LASTS, wake: () => host?.wake(),
    read: (asked, watch) => readFace(host!.take('star-life'), asked, watch) });

  const starLifeFor = (address: string, moment: Moment): StarLifeFace | undefined => {
    if (!host || !imaginedEnabled) return undefined;
    const answer = lives.at({ address, moment });
    return answer?.ok ? answer.value : undefined;
  };

  const pictureLevel: WorldLevel<PictureStarCell> = {
    steady: true,
    *here(parent, eye) {
      if (!('materialize' in parent)) return;
      const systemStar = parent as SystemStar;
      const made = systemStar.materialize();
      if (!made) return;
      const { scene } = made;
      const galaxy = galaxyOfSystem(scene, eye), star = starOfSystem(scene);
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
      lives.begin(imaginedEnabled);
      accretion.begin?.(request);
    },
    levels(ask: WorldAsk): Readonly<Record<string, WorldLevel<Cell>>> {
      const acc = accretion.levels(ask);
      return ask.request.picture ? { ...acc, [PICTURE_LEVEL]: pictureLevel } : acc;
    },
  };
}
