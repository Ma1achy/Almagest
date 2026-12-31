import { NEAR_REACH_KPC } from '../../../../makers/cosmos/galaxy/scene/stellar/near-light';
import { pictureLimit, type NearView } from '../../../../makers/cosmos/galaxy/subsystems/near/stars';
import { NEAR_ROWS } from '../../../../makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../camera/flight/state';
import { SR_PER_ARCSEC2 } from '../../../simulate/light/lens/units';
import { hasWorkers } from '../../../run/jobs/index';
import type { VolumeBlock } from '../../picture/volume-store';
import { NearGroups } from './groups.gpu';

// source: e0d9805e3, the discs of young groups end at 4.6 lengths of a scene
const DISC_END = 4.6;

// source: OURS, two galaxies may stand at one address one after the other, and their rows are not the same
let openings = 0;

export class NearShare {
  private readonly groups: NearGroups;
  private readonly reach: number;
  private readonly name: string;
  private revision = 0;
  private known = '';
  private block?: VolumeBlock;
  private within = false;
  private stood?: string;

  constructor(ctx: GalaxyStructureContext, name: string, again: () => void) {
    this.name = `${name}.${++openings}`;
    this.groups = new NearGroups(ctx, true, again);
    this.groups.copies = true;
    this.reach = NEAR_REACH_KPC / ctx.units.kpcPerUnit;
  }

  select(camera: CameraState): void {
    const eye = cameraEye(camera), focalPx = cameraFocalPx(camera), back = [...cameraRotationMatrix(camera).slice(6, 9)];
    this.within = Math.abs(eye[2]) < this.reach && Math.hypot(eye[0], eye[1]) < DISC_END + this.reach;
    const stood = eye.join();
    const flies = this.stood !== stood;
    this.stood = stood;
    if (!this.within || flies && !hasWorkers()) return;
    const view: NearView = { eye: [...eye], ahead: back.map(x => -x), half: Math.atan(Math.hypot(camera.width, camera.height) / 2 / focalPx), limit: pictureLimit(1 / focalPx ** 2 / SR_PER_ARCSEC2, 0) };
    this.groups.update(view, false);
    if (this.known === this.groups.key) return;
    this.known = this.groups.key;
    const { keep, inverseReach } = this.groups, data = new Float32Array(4 * (1 + NEAR_ROWS));
    data[0] = inverseReach;
    if (keep) data.set(keep, 4);
    this.block = keep && { key: this.name + '/near', revision: ++this.revision, data };
  }

  get stars() { return this.within ? this.groups.copy : null; }
  get kept(): VolumeBlock | undefined { return this.within ? this.block : undefined; }
  get pending() { return this.within && this.groups.pending; }
  weight(index: number): number { return this.groups.weight(index); }
  destroy(): void { this.groups.destroy(); }
}
