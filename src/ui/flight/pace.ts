import { cameraEye, clearance, computeDistanceScaledSpeedMult, estimateNearestStructureDistanceHr, HEIGHTS_PER_SEC, type CameraState } from '../../engine/render/camera/flight/state';
import { type FlightFrames } from '../../core/physics/frames/flight';
import { gait } from '../../engine/simulate/solid/visitor';

export const MIN_SPEED_MS = 0.2, WALK_MAX_SPEED_MS = 12, FLY_MAX_UNIT_S = 50;
const FLY_USUAL_UNIT_S = 1.8;

export interface Mover {
  camera(): CameraState;
  frames(): FlightFrames;
  walking(): boolean;
  inSystem(): boolean;
  unitM(): number;
  gravityMs2(): number;
  anchors(): Parameters<typeof estimateNearestStructureDistanceHr>[1];
  changed(): void;
}

export class Pace {
  onSpeed?: (speedMs: number) => void;
  private walkMs: number | null = null;
  private flySet = false;
  constructor(private readonly mover: Mover) {}

  get walkingMs(): number | undefined { return this.walkMs ?? undefined; }
  setWalkingMs(speedMs: number | undefined): void {
    this.walkMs = speedMs !== undefined && Number.isFinite(speedMs)
      ? Math.min(WALK_MAX_SPEED_MS, Math.max(MIN_SPEED_MS, speedMs))
      : null;
  }
  reset(): void { this.walkMs = null; this.flySet = false; }
  noted(): () => void { const { walkMs, flySet } = this; return () => { this.walkMs = walkMs; this.flySet = flySet; }; }

  speedMs(): number {
    if (this.mover.walking()) return this.walkMs ?? this.gaitMs();
    const camera = this.mover.camera(), unitM = this.mover.unitM(), setMs = (camera.flySpeed ?? FLY_USUAL_UNIT_S) * this.distanceFactor() * unitM;
    if (!this.mover.inSystem() || this.flySet) return setMs;
    return Math.min(setMs, HEIGHTS_PER_SEC * clearance(camera, this.mover.frames()) * unitM);
  }
  rangeMs(): readonly [number, number] { return [MIN_SPEED_MS, this.mover.walking() ? WALK_MAX_SPEED_MS : FLY_MAX_UNIT_S * this.mover.unitM()]; }
  share(): number {
    const [least, most] = this.rangeMs(), speed = Math.min(most, Math.max(least, this.speedMs()));
    return Math.log(speed / least) / Math.log(most / least);
  }
  setShare(share: number): void {
    const [least, most] = this.rangeMs(), speed = least * (most / least) ** Math.min(1, Math.max(0, share));
    if (this.mover.walking()) this.walkMs = speed;
    else {
      const unitM = this.mover.unitM();
      this.setFly(Math.min(FLY_MAX_UNIT_S, Math.max(MIN_SPEED_MS / unitM, speed / (unitM * this.distanceFactor()))));
    }
    this.tell(speed);
  }
  faster(by: number): void {
    if (this.mover.walking()) {
      this.walkMs = Math.min(WALK_MAX_SPEED_MS, Math.max(MIN_SPEED_MS, (this.walkMs ?? this.gaitMs()) * Math.exp(by)));
      this.tell(this.walkMs); return;
    }
    const camera = this.mover.camera(), inSystem = this.mover.inSystem(), least = MIN_SPEED_MS / this.mover.unitM(), eased = inSystem ? HEIGHTS_PER_SEC * clearance(camera, this.mover.frames()) : Infinity;
    let speed = camera.flySpeed ?? FLY_USUAL_UNIT_S;
    if (inSystem && speed > eased && eased > least && (by < 0 || !this.flySet)) speed = eased;
    this.setFly(Math.min(FLY_MAX_UNIT_S, Math.max(least, speed * Math.exp(by))));
    this.tell(this.speedMs());
  }
  fromFeet(): void {
    const unitM = this.mover.unitM();
    if (this.walkMs !== null) this.setFly(this.walkMs / unitM);
    else if ((this.mover.camera().flySpeed ?? FLY_USUAL_UNIT_S) * unitM > 1e6) this.setFly(Math.max(this.gaitMs() * 3, 5) / unitM);
  }
  ontoFeet(): void {
    const speed = (this.mover.camera().flySpeed ?? FLY_USUAL_UNIT_S) * this.mover.unitM();
    if (this.flySet && speed <= WALK_MAX_SPEED_MS) this.walkMs = Math.max(MIN_SPEED_MS, speed);
  }

  private gaitMs(): number { return gait(this.mover.gravityMs2()).walk; }
  private distanceFactor(): number {
    const camera = this.mover.camera();
    if (this.mover.inSystem() || (camera.autoDistanceSpeed ?? true) === false) return 1;
    return computeDistanceScaledSpeedMult(estimateNearestStructureDistanceHr(cameraEye(camera), this.mover.anchors()));
  }
  private setFly(unitsPerS: number): void { this.mover.camera().flySpeed = unitsPerS; this.flySet = true; }
  private tell(speedMs: number): void { this.onSpeed?.(speedMs); this.mover.changed(); }
}
