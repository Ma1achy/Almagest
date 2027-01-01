import { each } from '../../../../core/math/geometry/components';
import { len, scale, sub, unit } from '../../../../core/math/vec';
import { convert, PC_PER_KM, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { litBall, type LitBall } from '../../../../core/physics/light/lambert-ball';
import { starIrradianceWm2 } from '../../../../core/physics/light/stellar';
import type { UnitInterval } from '../../../../core/units';
import type { AnswerFault } from '../../../../universe/address/faces';
import { readFace, Readings } from '../../../../universe/address/readings';
import { SECOND } from '../../../../universe/time/clock';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { FlatScene, FlatSpace } from '../../debug-picture/scene';
import type { WorldHost } from '../../level/open-world';
import type { BareRequest } from '../../frame/choice';
import type { GroundBody } from '../../level/system';
import type { Cell, Eye, World, WorldLevel } from '../../level/world';
import { powerW, type Channels } from '../../picture/bands';

export type BodyLightCollector = (body: GroundBody, out: FlatScene, eye: Eye) => true | false | readonly string[];
const collectors = new WeakMap<object, BodyLightCollector>();

export function attachBodyLight<T extends Cell, P extends Cell>(level: WorldLevel<T, P>, collect: BodyLightCollector): WorldLevel<T, P> {
  collectors.set(level, collect);
  return level;
}

interface Emitter { galaxyAddress: string; address: string; positionM: Vec3; radiusM: number; watts: Vec3; readonly light?: LitBall; readonly bareShare?: Vec3; readonly ground?: UnitInterval }
export interface BodySpace extends FlatSpace { emitters?: Emitter[] }
// source: ESTIMATE, a flare or the beat of a star takes a minute or more
const STAR_LIGHT_LASTS = 10n * SECOND;

const TWO_SUNS = 2;
// source: OURS, a world sends its stars' light back by the phase it stands in; what it gives of its own it gives every way
function lightOf({ sphere, suns = [], system, groundShown }: GroundBody, watts: Vec3, reflected: Vec3, eye: Eye): Pick<Emitter, 'watts' | 'light' | 'ground'> {
  if (sphere.albedo === undefined || !suns.length) return { watts };
  const metres = system.unitPc * 1000 / PC_PER_KM, from = (to: Vec3) => unit(sub(to, sphere.position)), strength = suns.map(sun => starIrradianceWm2(sun.radiusM, sun.temperatureK, len(sub(sun.position, sphere.position))));
  const brightest = suns.map((sun, i) => ({ toward: from(sun.position), share: strength[i]! })).sort((a, b) => b.share - a.share).slice(0, TWO_SUNS), whole = brightest.reduce((sum, { share }) => sum + share, 0);
  const light = litBall(sub(watts, reflected), reflected, sphere.radiusM, brightest.map(({ toward, share }) => ({ toward, share: share / whole })), from(scale(convert(eye.at, system).offset, metres)));
  return { watts: light.watts, light, ...groundShown !== undefined && groundShown < 1 && { ground: groundShown } };
}

export class BodyLight {
  private readonly readings: Readings<LightOf>;
  constructor(host: WorldHost, wake: () => void) {
    this.readings = new Readings<LightOf>({ face: 'light', lasts: STAR_LIGHT_LASTS, wake, read: (asked, watch) => readFace(host.take('light'), asked, watch) });
  }

  begin(lit: boolean) { this.readings.begin(lit); }

  collect(request: BareRequest, channels: Channels, tell: (fault: AnswerFault) => void) {
    return (body: GroundBody, out: FlatScene, eye: Eye): ReturnType<BodyLightCollector> => {
      const address = body.pictureKey;
      if (!address || !body.place) {
        tell({ kind: 'part-not-in-yet', what: 'Address for light from ' + body.address });
        return false;
      }
      const answer = this.readings.at({ address, moment: request.time });
      if (!answer) return [address];
      const reflected: Vec3 = [0, 0, 0], power = answer.ok ? powerW(answer.value, channels, reflected) : answer;
      if (!power.ok) {
        if (power.error.kind !== 'nothing-there') tell(power.error);
        return false;
      }
      const space: BodySpace = out.spaces[out.space(body.system)]!;
      const bare = answer.ok && answer.value.givesUnderClouds, alone: Vec3 = [0, 0, 0];
      if (bare) { const told = powerW({ gives: bare }, channels, alone); if (!told.ok) tell(told.error); }
      const { position, radiusM } = body.sphere;
      (space.emitters ??= []).push({ galaxyAddress: body.place.galaxy, address, positionM: position, radiusM: radiusM + (answer.ok && answer.value.surfaceM || 0), ...lightOf(body, power.value, reflected, eye), ...bare && { bareShare: each(c => reflected[c]! > 0 ? alone[c]! / reflected[c]! : 1) } });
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
      const light = collect(body, scene, eye);
      if (light === true) scene.spectra.discardAfter(before);
      if (typeof light === 'boolean') return late;
      return late ? [...late, ...light] : light;
    },
  } } };
}
