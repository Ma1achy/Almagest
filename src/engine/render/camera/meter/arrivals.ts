import type { FlightFrames } from '../../../../core/physics/frames/flight';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import type { BodyScene } from '../../../simulate/worlds/scene';
import { cameraViewKey, type CameraState } from '../flight/state';
import { cameraIn } from '../flight/view-axes';
import { galaxyReading, galaxyWhite, groundLevel } from './awaited';
import { readingOf, type MeterReading } from './histogram';
import type { Subject } from './subject';
import { worldAwaited, type WorldSeen } from './world-seen';

export interface Aim { readonly camera: CameraState; readonly frames: FlightFrames; readonly galaxy: string; readonly bodies: BodyScene | null; readonly record?: ProceduralGalaxyParams; readonly galaxyLit?: boolean }
interface Come { readonly swept?: boolean; readonly solid?: boolean }
interface Look { readonly obs: ObsState; readonly subject?: Subject; readonly world?: WorldSeen }

export class Arrivals {
  private aim?: Aim;
  private within?: CameraState;
  private galaxyHere = '';
  private worldHere = '';
  private white = { key: '', nmgyArcsec2: 0 };
  private reading: { key: string; of?: MeterReading } = { key: '' };

  get expectedWhite(): number { return this.white.nmgyArcsec2; }

  expect(aim: Aim): void {
    const frame = aim.frames.known.find(({ id }) => id === aim.galaxy);
    this.aim = aim;
    this.within = frame && cameraIn(aim.camera, aim.frames, frame);
  }

  awaited(come: Come, { obs, subject, world }: Look): { white: number; ground: number } {
    this.see(come);
    const { aim, within } = this;
    if (!aim) return { white: 0, ground: 0 };
    const ground = world && this.worldHere !== world.nearest ? groundLevel(world) : 0;
    if (this.galaxyHere === aim.galaxy || !aim.record || !within || !subject) return { white: 0, ground };
    const key = [aim.galaxy, obs.look, cameraViewKey(within)].join('/');
    if (this.white.key !== key) this.white = { key, nmgyArcsec2: galaxyWhite(aim.record, within, obs, subject) };
    return { white: this.white.nmgyArcsec2, ground };
  }

  awaitedReading(come: Come): MeterReading | undefined {
    this.see(come);
    const { aim, within } = this;
    if (!aim) return;
    const world = aim.bodies && worldAwaited(aim.bodies, aim.camera, aim.frames);
    if (world) return this.worldHere !== world.id && world.groundCdM2 > 0 ? readingOf([world.groundCdM2]) : undefined;
    if (this.galaxyHere === aim.galaxy || !aim.record || !within) return;
    const key = [aim.galaxy, cameraViewKey(within)].join('/');
    if (this.reading.key !== key) this.reading = { key, of: galaxyReading(aim.record, within) };
    return this.reading.of;
  }

  private see({ swept, solid }: Come): void {
    const { aim } = this;
    if (!aim || !swept) return;
    if (aim.galaxyLit) this.galaxyHere = aim.galaxy;
    if (!solid || !aim.bodies) return;
    const world = worldAwaited(aim.bodies, aim.camera, aim.frames);
    if (world) this.worldHere = world.id;
  }
}
