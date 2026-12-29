import type { Frame, Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../core/result';
import type { AnswerFault, PlaceAsked, Take } from '../../universe/address/faces';
import type { StarSystem } from '../../universe/systems/record';
import type { BodyScene } from '../../engine/simulate/worlds/scene';
import { systemFrame } from './placement';
import { placed } from './scene';

interface SystemPlace extends PlaceAsked {
  readonly parent: Frame;
  readonly atGalaxyUnits: Readonly<Vec3>;
}

interface SystemFrame {
  readonly system: StarSystem;
  readonly frame: Frame;
}

export class SystemScenes {
  private readonly branches = new WeakMap<Frame, Map<string | number, SystemFrame>>();

  frame(system: StarSystem, parent: Frame, atGalaxyUnits: Readonly<Vec3>, id?: string): Frame {
    let branch = this.branches.get(parent);
    if (!branch) this.branches.set(parent, branch = new Map());

    const key = id ?? system.spec.seed;
    const held = branch.get(key);
    if (held?.system === system && held.frame.offset.every((value, axis) => value === atGalaxyUnits[axis])) return held.frame;

    const frame = systemFrame(system, parent, [...atGalaxyUnits], id);
    branch.set(key, { system, frame });
    return frame;
  }

  async at(take: Take, { address, moment, parent, atGalaxyUnits }: SystemPlace, eyeM: Vec3 | null = null): Promise<Result<BodyScene, AnswerFault>> {
    const ages = await take('ages');
    if (!ages.ok) return ages;
    const dated = await ages.value.of({ address, moment });
    if (!dated.ok) return dated;
    if (dated.value.phase === 'not yet') return failed({ kind: 'nothing-there', address, what: 'a star system at this date' });
    const system = dated.value.system?.system;
    if (!system) return failed({ kind: 'part-not-in-yet', what: 'the star system at ' + address });
    const frame = this.frame(system, parent, atGalaxyUnits, parent.id + '/system/' + address);
    return succeeded(placed(system, frame, moment, eyeM));
  }
}
