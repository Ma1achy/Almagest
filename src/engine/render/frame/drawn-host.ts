import { heard, noteFault } from '../../../core/workers/spawn';
import { PC_PER_KM, type Vec3 } from '../../../core/physics/frames/coordinates';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix } from '../camera/flight/state';
import { NEAR_M } from '../debug-picture/view';
import type { LooksPass } from '../drawn/looks/pass.gpu';
import type { Seen } from '../drawn/looks/uniforms';
import type { Lease } from '../gpu/context.gpu';
import type { Over } from '../debug-picture/passes.gpu';
import type { FlatFrame, Host } from './hosts';

export function seenOf({ camera, frames }: Pick<FlatFrame, 'camera' | 'frames'>): Seen {
  const { origin, shift } = cameraFrame(camera), rows = cameraRotationMatrix(camera), metres = frames.scene.unitPc * 1000 / PC_PER_KM;
  const eyeM = [0, 1, 2].map(i => (origin[i]! + shift * rows[6 + i]!) * metres) as Vec3;
  return { width: camera.width, height: camera.height, focalPx: cameraFocalPx(camera), nearM: NEAR_M, rows, eyeM, address: frames.scene.id };
}

export class DrawnHost implements Host<FlatFrame> {
  readonly name = 'drawn';
  readonly needs = [] as const;
  readonly reusable = true;
  readonly chipMs = null;
  private frame?: FlatFrame;
  private pass?: LooksPass;
  private opening = false;
  private fault?: string;
  private closed = false;
  private readonly layer: Over = {
    behind: (width, height) => this.pass!.behind(width, height),
    finish: (encoder, depth, into) => this.pass!.encode(encoder, depth, into, seenOf(this.frame!), this.frame!.drawn!.mode),
  };

  constructor(private readonly lease: Lease) {}

  get over() { return this.pass && this.frame?.drawn ? this.layer : undefined; }
  get waiting() { return this.opening; }
  get bytes() { return this.pass?.bytes ?? 0; }

  prepare(frame: FlatFrame) {
    this.frame = frame;
    const { drawn } = frame;
    if (!drawn) {
      this.pass?.rest();
      return false;
    }
    if (!this.pass && !this.opening && !this.fault) this.open(drawn);
    if (this.fault) noteFault(this.fault);
    return !!this.pass;
  }

  private open({ mode, format, wake }: NonNullable<FlatFrame['drawn']>) {
    this.opening = true;
    heard(import('../drawn/looks/pass.gpu').then(({ LooksPass }) => LooksPass.open(this.lease.device, format, mode)).then(opened => {
      this.opening = false;
      if (!opened.ok) this.fault = opened.error.message;
      else if (this.closed) opened.value.destroy();
      else this.pass = opened.value;
      wake();
    }), 'The drawn looks could not start');
  }

  draw() { return false; }

  destroy() {
    this.closed = true;
    this.pass?.destroy();
    this.pass = undefined;
  }
}

export const openDrawn = async (lease: Lease) => new DrawnHost(lease);
