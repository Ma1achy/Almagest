import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { AnswerFault } from '../../../../universe/address/faces';
import { readFace, Readings } from '../../../../universe/address/readings';
import { SECOND } from '../../../../universe/time/clock';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { FlatScene, FlatSpace } from '../../debug-picture/scene';
import type { WorldHost } from '../../level/open-world';
import type { BareRequest } from '../../frame/choice';
import type { GroundBody } from '../../level/system';
import type { Cell, World, WorldLevel } from '../../level/world';
import { powerW, type Channels } from '../../picture/bands';

export type BodyLightCollector = (body: GroundBody, out: FlatScene) => true | false | readonly string[];
const collectors = new WeakMap<object, BodyLightCollector>();

export function attachBodyLight<T extends Cell, P extends Cell>(level: WorldLevel<T, P>, collect: BodyLightCollector): WorldLevel<T, P> {
  collectors.set(level, collect);
  return level;
}

interface Emitter { galaxyAddress: string; address: string; positionM: Vec3; radiusM: number; watts: Vec3 }
export interface BodySpace extends FlatSpace { emitters?: Emitter[] }
// source: ESTIMATE, a flare or the beat of a star takes a minute or more
const STAR_LIGHT_LASTS = 10n * SECOND;

export class BodyLight {
  private readonly readings: Readings<LightOf>;
  constructor(host: WorldHost, wake: () => void) {
    this.readings = new Readings<LightOf>({ face: 'light', lasts: STAR_LIGHT_LASTS, wake, read: (asked, watch) => readFace(host.take('light'), asked, watch) });
  }

  begin(lit: boolean) { this.readings.begin(lit); }

  collect(request: BareRequest, channels: Channels, tell: (fault: AnswerFault) => void) {
    return (body: GroundBody, out: FlatScene): ReturnType<BodyLightCollector> => {
      const address = body.pictureKey;
      if (!address || !body.place) {
        tell({ kind: 'part-not-in-yet', what: 'Address for light from ' + body.address });
        return false;
      }
      const answer = this.readings.at({ address, moment: request.time });
      if (!answer) return [address];
      const power = answer.ok ? powerW(answer.value, channels) : answer;
      if (!power.ok) {
        if (power.error.kind !== 'nothing-there') tell(power.error);
        return false;
      }
      const space: BodySpace = out.spaces[out.space(body.system)]!;
      const { position, radiusM } = body.sphere;
      (space.emitters ??= []).push({ galaxyAddress: body.place.galaxy, address, positionM: position, radiusM, watts: power.value });
      return true;
    };
  }
}

export function withBodyLight(world: World): World {
  const systems = world.levels.systems;
  const level = world.levels.interstellar;
  const collect = level && collectors.get(level);
  if (!systems || !collect) return world;
  return { ...world, levels: { ...world.levels, systems: { ...systems,
    flat(item, eye, scene, radiusPx, errorPx) {
      const body = item as GroundBody;
      const before = scene.spectra.count;
      const late = systems.flat(item, eye, scene, radiusPx, errorPx);
      if (body.ring || body.chart && !body.chart.resolved.has(body.sphere.id)) return late;
      const light = collect(body, scene);
      if (light === true) scene.spectra.discardAfter(before);
      if (typeof light === 'boolean') return late;
      return late ? [...late, ...light] : light;
    },
  } } };
}
