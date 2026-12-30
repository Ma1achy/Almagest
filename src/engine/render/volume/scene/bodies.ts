import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { FlatScene, FlatSpace } from '../../debug-picture/scene';
import type { WorldHost } from '../../level/open-world';
import type { BareRequest } from '../../frame/choice';
import type { GroundBody } from '../../level/system';
import type { Cell, World, WorldLevel } from '../../level/world';
import { powerW, type Channels } from '../../picture/bands';
import type { RingSheet } from '../../picture/ring';

export type BodyLightCollector = (body: GroundBody, out: FlatScene) => readonly string[] | undefined;
const collectors = new WeakMap<object, BodyLightCollector>();

/** A ring of a world as the light picture takes it: places in metres in the system's frame, the star's power in watts in each channel. */
export interface RingLight { address: string; globe: string; centreM: Vec3; pole: Vec3; sunM: Vec3; sunRadiusM: number; sunW: Vec3; sheet: RingSheet }

export function attachRingLight<T extends Cell, P extends Cell>(level: WorldLevel<T, P>, collect: BodyLightCollector): WorldLevel<T, P> {
  ringCollected.set(level, collect);
  return level;
}
const ringCollected = new WeakMap<object, BodyLightCollector>();

export function attachBodyLight<T extends Cell, P extends Cell>(level: WorldLevel<T, P>, collect: BodyLightCollector): WorldLevel<T, P> {
  collectors.set(level, collect);
  return level;
}

interface Emitter { galaxyAddress: string; address: string; positionM: Vec3; radiusM: number; watts: Vec3 }
export interface BodySpace extends FlatSpace { emitters?: Emitter[]; rings?: RingLight[] }
interface Pending {
  used: boolean;
  moment: bigint;
  answer?: Answer<LightOf>;
  stop?: () => void;
}

export class BodyLight {
  private readonly pending = new Map<string, Pending>();
  constructor(private readonly host: WorldHost, private readonly wake: () => void) {}

  begin(request: BareRequest, lit: boolean) {
    for (const [address, entry] of this.pending) {
      if (!lit || !entry.used || request.time !== entry.moment) {
        this.pending.delete(address);
        entry.stop?.();
      }
      entry.used = false;
    }
  }

  private async read(address: string, entry: Pending): Promise<Answer<LightOf>> {
    const light = await this.host.take('light');
    if (!light.ok) return light;
    if (this.pending.get(address) === entry) entry.stop = light.value.moved?.(moved => {
      if (touches(moved, address) && this.pending.get(address) === entry) {
        entry.stop?.();
        this.pending.delete(address);
        this.wake();
      }
    });
    return light.value.of({ address, moment: entry.moment });
  }

  private async load(address: string, entry: Pending) {
    const read = await attemptAsync(() => this.read(address, entry),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'light', why: String(why) }));
    if (this.pending.get(address) !== entry) return;
    entry.answer = read.ok ? read.value : read;
    this.wake();
  }

  collect(request: BareRequest, channels: Channels, tell: (fault: AnswerFault) => void) {
    return (body: GroundBody, out: FlatScene): readonly string[] | undefined => {
      const address = body.pictureKey;
      if (!address || !body.place) {
        tell({ kind: 'part-not-in-yet', what: 'Address for light from ' + body.address });
        return;
      }
      let entry = this.pending.get(address);
      if (!entry) {
        entry = { used: true, moment: request.time };
        this.pending.set(address, entry);
        heard(this.load(address, entry), 'Light from ' + address);
      }
      entry.used = true;
      if (!entry.answer) return [address];
      const power = entry.answer.ok ? powerW(entry.answer.value, channels) : entry.answer;
      if (!power.ok) { tell(power.error); return; }
      const space: BodySpace = out.spaces[out.space(body.system)]!;
      const { position, radiusM } = body.sphere;
      (space.emitters ??= []).push({ galaxyAddress: body.place.galaxy, address, positionM: position, radiusM, watts: power.value });
    };
  }
}

export function withBodyLight(world: World): World {
  const systems = world.levels.systems;
  const level = world.levels.interstellar;
  const collect = level && collectors.get(level);
  const ringed = Object.values(world.levels).flatMap(one => ringCollected.get(one) ?? []);
  if (!systems || !collect) return world;
  return { ...world, levels: { ...world.levels, systems: { ...systems,
    flat(item, eye, scene, radiusPx, errorPx) {
      const body = item as GroundBody;
      const before = scene.spectra.count;
      const late = systems.flat(item, eye, scene, radiusPx, errorPx);
      if (body.ring) {
        const waited = ringed.flatMap(lay => lay(body, scene) ?? []);
        return waited.length ? [...late ?? [], ...waited] : late;
      }
      if (body.chart && !body.chart.resolved.has(body.sphere.id)) return late;
      scene.spectra.discardAfter(before);
      const waiting = collect(body, scene);
      return waiting && late ? [...late, ...waiting] : waiting ?? late;
    },
  } } };
}
