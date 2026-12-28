import { cos, sin } from '../../../core/math/det';
import type { PlaceGround } from './faces';
import { clampScalar, hypot2, TAU_RAD, type Vec3M } from './math';
import type { MindChange } from './memory/store';

const EDGE_M = 80;
const LOOK_STEP_M = 40;
const LOOK_WAYS = 16;

export const blocksOf = (changes: readonly MindChange[]) => changes.filter(change => change.kind === 'block');

export class OpenGround {
  constructor(readonly face: PlaceGround) {}

  on(xM: number, yM: number): Vec3M { return [xM, yM, this.face.heightM(xM, yM)]; }

  isOpenAt(xM: number, yM: number, changes: readonly MindChange[] = []): boolean {
    const limit = 0.5 * this.face.sideM - EDGE_M;
    return Math.abs(xM) < limit && Math.abs(yM) < limit && this.face.openAt(xM, yM) &&
      !blocksOf(changes).some(({ placeM, radiusM }) => hypot2(xM - placeM[0], yM - placeM[1]) <= radiusM);
  }

  nearestOpen(centreM: Vec3M, changes: readonly MindChange[] = []): Vec3M {
    for (let radius = 0; radius < this.face.sideM; radius += LOOK_STEP_M) {
      for (let k = 0; k < (radius ? LOOK_WAYS : 1); k++) {
        const x = centreM[0] + radius * cos(TAU_RAD * k / LOOK_WAYS), y = centreM[1] + radius * sin(TAU_RAD * k / LOOK_WAYS);
        if (this.isOpenAt(x, y, changes)) return this.on(x, y);
      }
    }
    return this.on(centreM[0], centreM[1]);
  }

  foodAt(xM: number, yM: number, changes: readonly MindChange[] = []): number {
    let value = this.face.foodShare(xM, yM);
    for (const change of changes) {
      if (change.kind !== 'lure') continue;
      const away = hypot2(xM - change.placeM[0], yM - change.placeM[1]);
      if (away < change.radiusM) value += change.yieldBoost * (1 - away / change.radiusM);
    }
    return clampScalar(value, 0, 2);
  }

  slopePushMps2(xM: number, yM: number): Vec3M {
    const h = this.face.heightM.bind(this.face), step = 0.5;
    return [3 * (h(xM - step, yM) - h(xM + step, yM)) / (2 * step), 3 * (h(xM, yM - step) - h(xM, yM + step)) / (2 * step), 0];
  }
}
