import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { ContactBox } from '../../../life/creatures/growth/builders';
import type { Frame3 } from '../architecture/buildings/house/roof';
import { place } from '../architecture/buildings/house/roof';
import type { RoomStair } from './gives';
import type { RoomBody } from './rooms';

export type FloorBounds = readonly [leftM: number, frontM: number, rightM: number, backM: number];

// source: architecture/buildings/house/front.ts, the existing stair proportion of 0.30 m tread to 0.17 m rise.
export const stairTreadM = (riseM: number) => riseM * (0.30 / 0.17);

export function roomBox(frame: Frame3, what: string, [x0, y0, x1, y1]: FloorBounds, lowM: number, highM: number): ContactBox {
  return {
    form: 'box', what, c: place(frame, (x0 + x1) / 2, (y0 + y1) / 2, (lowM + highM) / 2),
    turn: [frame.x, frame.y, [0, 0, 1]], half: [(x1 - x0) / 2, (y1 - y0) / 2, (highM - lowM) / 2],
  };
}

export function stairFloors(
  frame: Frame3, ground: FloorBounds, upper: FloorBounds, storeysM: readonly number[], body: RoomBody, thicknessM: number,
): Answer<{ stairs: RoomStair[]; floors: ContactBox[]; steps: ContactBox[]; areasM2: number[] }> {
  const stairs: RoomStair[] = [], floors: ContactBox[] = [], steps: ContactBox[] = [];
  const widthM = body.doorWidthM;
  const areasM2: number[] = [];
  let floorM = 0, opening: FloorBounds | undefined;
  for (const [floor, riseM] of storeysM.entries()) {
    const bounds = floor ? upper : ground;
    const [slabLeftM, slabFrontM, slabRightM, slabBackM] = bounds;
    const slabs: FloorBounds[] = opening ? [
      [slabLeftM, slabFrontM, opening[0], slabBackM], [opening[2], slabFrontM, slabRightM, slabBackM],
      [opening[0], slabFrontM, opening[2], opening[1]], [opening[0], opening[3], opening[2], slabBackM],
    ] : [bounds];
    for (const slab of slabs) {
      if (slab[2] > slab[0] && slab[3] > slab[1]) floors.push(roomBox(frame, floor ? 'upper floor' : 'ground floor', slab, floorM - thicknessM, floorM));
    }
    areasM2.push(slabs.reduce((area, [x0, y0, x1, y1]) => area + (x1 - x0) * (y1 - y0), 0));
    if (floor === storeysM.length - 1) break;
    const leftM = Math.max(slabLeftM, upper[0]), frontM = Math.max(slabFrontM, upper[1]);
    const rightM = Math.min(slabRightM, upper[2]), backM = Math.min(slabBackM, upper[3]);
    const count = Math.ceil(riseM / body.stepRiseM);
    const stepM = riseM / count;
    const treadM = stairTreadM(stepM);
    const front = floor % 2 === 0;
    const x0 = front ? leftM : rightM - widthM;
    const x1 = x0 + widthM;
    const y0 = front ? frontM + widthM : backM - widthM;
    const y1 = y0 + (front ? 1 : -1) * treadM * (count - 1);
    const lowM = Math.min(y0, y1), highM = Math.max(y0, y1);
    if (riseM - thicknessM < body.heightM || rightM - leftM < 2 * widthM ||
      lowM < frontM + widthM || highM > backM - widthM || !Number.isSafeInteger(count) || count < 2 ||
      (rightM - leftM) * (backM - frontM) - widthM * (highM - lowM) < body.minRoomM2) {
      return failed({ kind: 'outside-law', law: 'stairs', says: 'There is too little room for steps and landings that fit the residents.' });
    }
    opening = [x0, lowM, x1, highM];
    const points = [place(frame, (x0 + x1) / 2, y0, floorM)];
    for (let step = 0; step < count - 1; step++) {
      const startM = y0 + (front ? 1 : -1) * treadM * step;
      const endM = y0 + (front ? 1 : -1) * treadM * (step + 1);
      const topM = floorM + stepM * (step + 1);
      const tread: FloorBounds = [x0, Math.min(startM, endM), x1, Math.max(startM, endM)];
      steps.push(roomBox(frame, 'stairs', tread, floorM, topM));
      points.push(place(frame, (x0 + x1) / 2, (startM + endM) / 2, topM));
    }
    floorM += riseM;
    points.push(place(frame, (x0 + x1) / 2, y1, floorM));
    stairs.push({ id: 'stairs-' + (floor + 1), from: floor ? 'room-' + floor : 'front-room',
      to: 'room-' + (floor + 1), widthM, stepRiseM: stepM, points });
  }
  return succeeded({ stairs, floors, steps, areasM2 });
}
