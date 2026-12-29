import type { Stuff } from '../../../core/physics/matter/types';
import { positionAt, convert, convertVector, PC_PER_KM, type Frame, type FramePosition } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { NOT_MADE, type Matter } from './ground/triangles';
import { NO_WIDTH, TOO_LONG, UNMADE, type Body, type Space, type Touch } from './space';
import { along, len, mul, unit, type Vector3 } from './geometry/vec';
import { stepOf } from './visitor';
import { waterMet, waterOver } from './water';

export interface ContactWorld { readonly address: string; readonly space: Space; groundAt(moment: Moment): Frame }

export interface CastAsk { moment: Moment; from: FramePosition; wayM: Vector3; body?: Body; workSpans?: number }
interface Stop { distanceM: number; at: FramePosition; normal: Vector3; world: string }
export interface WaterStop extends Stop { fromBelow: boolean }
export interface Hit extends Stop {
  state: 'hit'; what: string; matter: Matter;
  stuff: Stuff;
  mover?: string;
  uncertainM: number;
}
export type Cast = (Hit | ({ state: 'unmade' | 'cut short' } & Stop) | { state: 'free'; distanceM: number }) & { water?: WaterStop };

export type SurfaceFault = { readonly kind: 'no such world'; readonly address: string } | { readonly kind: 'ground not made'; readonly address: string; readonly lowestM: number; readonly highestM: number };
export interface Surface {
  heightOverBallM: number; uncertainM: number;
  normal: Vector3; matter: Matter;
  waterM?: number; waterDepthM: number;
  aboveGroundM: number; clearanceM: number;
}

const METRE_PC = PC_PER_KM / 1000;
const inMetres = (frame: Frame) => frame.unitPc / METRE_PC;

export class Contact {
  private readonly worlds = new Map<string, ContactWorld>();
  constructor(worlds: Iterable<ContactWorld> = []) { for (const w of worlds) this.worlds.set(w.address, w); }

  cast({ moment, from, wayM, body = NO_WIDTH, workSpans = 1 }: CastAsk): Cast {
    const lengthM = len(wayM), unitM = inMetres(from.frame);
    let best: Cast = { state: 'free', distanceM: lengthM }, water: WaterStop | undefined;
    if (!(lengthM > 0)) return best;
    const dir = mul(wayM, 1 / lengthM);
    for (const world of this.inOrder()) {
      const { address, space } = world, ground = world.groundAt(moment), place = this.placeIn(from, ground), turned = (v: Vector3) => unit(convertVector(mul(v, 1 / unitM), from.frame, ground) as Vector3);
      const way = turned(dir), own = body.tall > 0 ? { ...body, up: turned(body.up) } : body;
      if (space.contents.movers?.length) space.at(stepOf(moment));
      const stop = (distanceM: number, normal: Vector3): Stop => ({ distanceM, at: positionAt(ground, mul(along(place, way, distanceM), 1 / inMetres(ground))), normal, world: address });
      let freeM = 0, touch: Touch | undefined;
      for (let span = 0; span < workSpans && freeM < best.distanceM; span++) {
        const restM = best.distanceM - freeM;
        touch = space.sweep(along(place, way, freeM), mul(way, restM), own);
        freeM += touch ? touch.t * restM : restM;
        if (touch?.what !== TOO_LONG) break;
      }
      const wet = waterMet(space.ground, place, way, freeM, own.r);
      if (wet && (!water || wet.distanceM < water.distanceM)) water = { ...stop(wet.distanceM, wet.normal), fromBelow: wet.fromBelow };
      if (touch) best = this.told(space, touch, stop(freeM, touch.n), own.r);
    }
    return water && water.distanceM <= best.distanceM ? { ...best, water } : best;
  }

  surface(address: string, moment: Moment, place: FramePosition): Result<Surface, SurfaceFault> {
    const world = this.worlds.get(address);
    if (!world) return failed({ kind: 'no such world', address });
    const { space } = world, { ground, contents: { relief } } = space, p = this.placeIn(place, world.groundAt(moment)), d = unit(p), uncertainM = relief.uncertainM ? relief.uncertainM(d) : 0;
    if (uncertainM === NOT_MADE) return failed({ kind: 'ground not made', address, lowestM: relief.least, highestM: relief.most });
    if (space.contents.movers?.length) space.at(stepOf(moment));
    const heightM = ground.height(d), waterM = waterOver(ground, d);
    return succeeded({ heightOverBallM: heightM, uncertainM, normal: ground.faces(d), matter: ground.matter(d, heightM), waterM, waterDepthM: waterM === undefined ? 0 : waterM - heightM,
      aboveGroundM: len(p) - relief.radiusM - heightM, clearanceM: space.clearanceM(p) });
  }

  private inOrder(): ContactWorld[] { return [...this.worlds.values()].sort((a, b) => a.address < b.address ? -1 : 1); }
  private placeIn(p: FramePosition, ground: Frame): Vector3 { return mul(convert(p, ground).offset, inMetres(ground)); }
  private told(space: Space, touch: Touch, stop: Stop, r: number): Cast {
    if (touch.what === TOO_LONG) return { state: 'cut short', ...stop };
    if (touch.what === UNMADE) return { state: 'unmade', ...stop };
    const matter = space.matterAt(touch, r), uncertainM = touch.land ? space.contents.relief.uncertainM?.(unit(touch.at)) ?? 0 : 0;
    return { state: 'hit', ...stop, what: touch.what, matter, stuff: touch.stuff ?? matter.what, mover: touch.mover, uncertainM };
  }
}
