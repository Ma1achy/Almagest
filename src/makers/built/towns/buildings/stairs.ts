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
): Answer<{ stairs: RoomStair[]; floors: ContactBox[]; steps: ContactBox[]; areasM2: number[]; clearCentreM?: number }> {
  const stairs: RoomStair[] = [], floors: ContactBox[] = [], steps: ContactBox[] = [];
  const widthM = body.doorWidthM;
  const areasM2: number[] = [];
  const leftM = Math.max(ground[0], upper[0]), frontM = Math.max(ground[1], upper[1]);
  const rightM = Math.min(ground[2], upper[2]), backM = Math.min(ground[3], upper[3]);
  const flights = storeysM.slice(0, -1).map(riseM => {
    const count = Math.ceil(riseM / body.stepRiseM);
    const stepM = riseM / count;
    return { count, stepM, treadM: stairTreadM(stepM) };
  });
  const turn = flights.some(({ count, treadM }) => (count - 1) * treadM + 2 * widthM > backM - frontM);
  const runM = Math.max(0, ...flights.map(({ count, treadM }) => (Math.ceil(count / 2) - 1) * treadM));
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
    const { count, stepM, treadM } = flights[floor]!;
    const front = turn || floor % 2 === 0;
    const x0 = front ? leftM : rightM - widthM;
    const x1 = x0 + widthM;
    const y0 = front ? frontM + widthM : backM - widthM;
    const y1 = turn ? y0 + runM : y0 + (front ? 1 : -1) * treadM * (count - 1);
    const lowM = Math.min(y0, y1), highM = Math.max(y0, y1) + (turn ? widthM : 0);
    const stairWidthM = turn ? 2 * widthM : widthM;
    const headroomM = turn && flights.length > 1 ? riseM - 2 * body.stepRiseM - thicknessM : riseM - thicknessM;
    if (headroomM < body.heightM || rightM - leftM < stairWidthM + widthM ||
      lowM < frontM + widthM || highM > (turn ? backM : backM - widthM) ||
      !Number.isSafeInteger(count) || count < (turn ? 4 : 2) ||
      (rightM - leftM) * (backM - frontM) - stairWidthM * (highM - lowM) < body.minRoomM2) {
      return failed({ kind: 'outside-law', law: 'stairs', says: 'There is too little room for steps and landings that fit the residents.' });
    }
    opening = [x0, lowM, x0 + stairWidthM, highM];
    const points = [place(frame, x0 + widthM / 2, y0, floorM)];
    function flight(xM: number, startM: number, endM: number, startStep: number, endStep: number) {
      const treads = endStep - startStep - 1;
      const edge = (i: number) => startM + (endM - startM) * i / treads;
      for (let i = 0; i < treads; i++) {
        const a = edge(i), b = edge(i + 1);
        const topM = floorM + stepM * (startStep + i + 1);
        const tread: FloorBounds = [xM, Math.min(a, b), xM + widthM, Math.max(a, b)];
        const bottomM = turn && floor ? topM - stepM - thicknessM : floorM;
        steps.push(roomBox(frame, 'stairs', tread, bottomM, topM));
        points.push(place(frame, xM + widthM / 2, (a + b) / 2, topM));
      }
    }
    if (turn) {
      const middle = Math.ceil(count / 2);
      const landingM = floorM + middle * stepM;
      flight(x0, y0, y1, 0, middle);
      steps.push(roomBox(frame, 'stairs', [x0, y1, x1 + widthM, highM],
        floor ? landingM - stepM - thicknessM : floorM, landingM));
      for (const edgeM of [x0, x1]) points.push(place(frame, edgeM + widthM / 2, y1 + widthM / 2, landingM));
      flight(x1, y1, y0, middle, count);
    } else flight(x0, y0, y1, 0, count);
    floorM += riseM;
    points.push(place(frame, (turn ? x1 : x0) + widthM / 2, turn ? y0 : y1, floorM));
    stairs.push({ id: 'stairs-' + (floor + 1), from: floor ? 'room-' + floor : 'front-room',
      to: 'room-' + (floor + 1), widthM, stepRiseM: stepM, points });
  }
  const clearCentreM = turn ? (leftM + 2 * widthM + rightM) / 2 : undefined;
  return succeeded({ stairs, floors, steps, areasM2, clearCentreM });
}
