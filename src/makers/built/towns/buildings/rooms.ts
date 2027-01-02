import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { ContactBox } from '../../../life/creatures/growth/builders';
import { frameOf, type Wing } from '../architecture/buildings/house/index';
import { place, type Frame3 } from '../architecture/buildings/house/roof';
import type { Room, RoomDoor, RoomStair } from './gives';
import { roomBox, stairFloors, type FloorBounds } from './stairs';

export interface RoomBody {
  readonly heightM: number;
  readonly doorWidthM: number;
  readonly doorHeightM: number;
  readonly minRoomM2: number;
  readonly stepRiseM: number;
}

interface Interior {
  readonly rooms: readonly Room[];
  readonly doors: readonly RoomDoor[];
  readonly panels: readonly ContactBox[];
  readonly floors: readonly ContactBox[];
  readonly stairs: readonly RoomStair[];
  readonly entrance: Frame3;
}

export function fitRooms(wing: Wing, body: RoomBody, fitApproach = false): Answer<Interior> {
  const front = wing.open.filter(hole => hole.side === 0 || hole.side === 3);
  const door = front.find(hole => hole.entrance) ??
    front.find(hole => hole.fill === 'door' || hole.fill === 'panel');
  if (!door || !wing.storeys.length || wing.skip?.length || wing.feet || wing.wall.lean || wing.upper?.lean) {
    return failed({ kind: 'part-not-in-yet', what: 'rooms for this building plan' });
  }
  const widthM = Math.max(door.w, body.doorWidthM);
  const heightM = Math.max(door.h, body.doorHeightM, body.heightM);
  // source: architecture/buildings/house/index.ts, timber floor at 0.02 m with soffit at -0.06 m.
  const floorThicknessM = 0.08;
  const floorHeightM = wing.storeys[0]!;
  const wallM = wing.wall.t;
  const sideM = door.side === 0 ? wing.w : wing.d;
  const lengthM = door.side === 0 ? wing.d : wing.w;
  const leftM = door.u - widthM / 2;
  const rightM = door.u + widthM / 2;
  const innerWidthM = sideM - 2 * wallM;
  const innerDepthM = lengthM - 2 * wallM;
  if (leftM <= wallM || rightM >= sideM - wallM || heightM >= floorHeightM - floorThicknessM || (!fitApproach && wing.base > body.stepRiseM) ||
      innerWidthM * innerDepthM < body.minRoomM2) {
    return failed({ kind: 'outside-law', law: 'room clearance', says: 'The entrance or room cannot fit its residents on this plot.' });
  }

  const axes = frameOf(wing);
  const frame = door.side === 0 ? axes
    : { o: place(axes, 0, wing.d, 0), x: axes.y.map(value => -value) as typeof axes.x, y: axes.x };
  const floorBounds = (insetM: number): FloorBounds => [insetM, insetM, sideM - insetM, lengthM - insetM];
  const ground = floorBounds(wallM);
  const upperBounds = wing.upper && wing.storeys.length > 1 ? floorBounds(wing.upper.t - (wing.jetty ?? 0)) : ground;
  const flights = stairFloors(frame, ground, upperBounds, wing.storeys, body, floorThicknessM);
  if (!flights.ok) return flights;
  const { stairs, floors, steps, areasM2, clearCentreM } = flights.value;
  const doors: RoomDoor[] = [
    { id: 'front', from: 'outside', to: 'front-room', atM: place(frame, door.u, 0, 0), widthM, heightM },
  ];
  const panels: ContactBox[] = [];
  const middleM = lengthM / 2;
  const depthM = (innerDepthM - wallM) / 2;
  const divided = !stairs.length && innerWidthM * depthM >= body.minRoomM2;
  if (divided) {
    doors.push({ id: 'between', from: 'front-room', to: 'back-room', atM: place(frame, door.u, middleM, 0), widthM, heightM });
    const panel = (startM: number, endM: number, lowM: number, highM: number) =>
      roomBox(frame, 'room partition', [startM, middleM - wallM / 2, endM, middleM + wallM / 2], lowM, highM);
    panels.push(panel(wallM, leftM, 0, floorHeightM),
      panel(rightM, sideM - wallM, 0, floorHeightM),
      panel(leftM, rightM, heightM, floorHeightM));
  }
  const room = (id: string, links: string[], floor: number, depthM: number, yM: number, zM = 0): Room => ({
    id, use: 'dwelling', floor, doors: links, areaM2: innerWidthM * depthM,
    widthM: innerWidthM, depthM, heightM: wing.storeys[floor]! - floorThicknessM, centreM: place(frame, clearCentreM ?? sideM / 2, yM, zM),
  });
  const rooms = divided
    ? [room('front-room', ['front', 'between'], 0, depthM, wallM + depthM / 2),
      room('back-room', ['between'], 0, depthM, lengthM - wallM - depthM / 2)]
    : [room('front-room', ['front'], 0, innerDepthM, middleM)];
  for (const [i, stair] of stairs.entries()) {
    const landing = stair.points.at(-1)!;
    const floorM = landing[2] - frame.o[2];
    const upperDepthM = upperBounds[3] - upperBounds[1];
    const upstairs = room(stair.to, [], i + 1, upperDepthM, middleM, floorM);
    rooms.push({ ...upstairs, widthM: upperBounds[2] - upperBounds[0], areaM2: areasM2[i + 1]! });
  }
  const ceilingM = wing.storeys.reduce((sum, heightM) => sum + heightM, 0);
  floors.push(roomBox(frame, 'ceiling', upperBounds, ceilingM - floorThicknessM, ceilingM));

  wing.open = wing.open.filter(hole => hole === door || hole.side !== door.side || hole.v >= heightM ||
    hole.u + hole.w / 2 <= leftM || hole.u - hole.w / 2 >= rightM);
  Object.assign(door, { w: widthM, h: heightM, v: 0, head: 'flat', fill: 'void', room: true });
  wing.customFloors = true;
  wing.partition = (hands, ruin) => {
    for (const part of [...panels, ...floors, ...steps]) {
      if (ruin && part.what !== 'ground floor') continue;
      const material = part.what === 'ground floor' ? 'ashlar'
        : part.what === 'upper floor' || part.what === 'stairs' ? wing.floors ?? 'oak-dark' : 'inside';
      hands.block(part.c, part.half, material, { x: part.turn[0] });
    }
  };
  return succeeded({ rooms, doors, panels: [...panels, ...steps], floors, stairs,
    entrance: { ...frame, o: doors[0]!.atM } });
}
