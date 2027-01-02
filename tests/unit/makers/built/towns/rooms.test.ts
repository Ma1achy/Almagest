import { describe, expect, it } from 'vitest';
import { fitRooms } from '../../../../../src/makers/built/towns/buildings/rooms';
import { opening } from '../../../../../src/makers/built/towns/architecture/buildings/house/needs';
import type { Wing } from '../../../../../src/makers/built/towns/architecture/buildings/house/index';

const wing = (): Wing => ({
  name: 'house', at: [0, 0], w: 8, d: 6, base: 0.1, storeys: [3],
  wall: { name: 'rubble', t: 0.4 },
  roof: { form: 'gable', tan: 1, eaves: 0.32, verge: 0.18, cover: 'tile', timber: 'oak' },
  open: [opening(0, 4, 0.02, 0.8, 1.9, { fill: 'door' })],
});
const body = { heightM: 2.1, doorWidthM: 1.6, doorHeightM: 2.35, minRoomM2: 12, stepRiseM: 0.2 };

describe('rooms and doors cut into the same building', () => {
  it('makes a route from the street through openings that clear the resident', () => {
    const house = wing();
    const answer = fitRooms(house, body);
    expect(answer.ok).toBe(true);
    if (!answer.ok) return;
    const { doors, rooms, panels } = answer.value;
    expect(rooms.map(room => room.doors)).toEqual([['front', 'between'], ['between']]);
    expect(doors.map(door => [door.from, door.to])).toEqual([['outside', 'front-room'], ['front-room', 'back-room']]);
    expect(doors.map(door => [door.widthM, door.heightM])).toEqual([[1.6, 2.35], [1.6, 2.35]]);
    expect(house.open[0]).toMatchObject({ w: 1.6, h: 2.35, v: 0, fill: 'void' });
    expect(panels).toHaveLength(3);
    for (const panel of panels) {
      const intersectsWidth = Math.abs(panel.c[0] - 4) + 1e-9 < panel.half[0] + body.doorWidthM / 2;
      const intersectsHeight = panel.c[2] - panel.half[2] + 1e-9 < house.base + body.doorHeightM;
      expect(intersectsWidth && intersectsHeight).toBe(false);
    }
  });

  it('returns one room when a partition would deprive each room of space', () => {
    const answer = fitRooms(wing(), { ...body, minRoomM2: 20 });
    expect(answer).toMatchObject({ ok: true, value: { rooms: [{ id: 'front-room' }], panels: [] } });
  });

  it('refuses a step the resident cannot climb without changing the house', () => {
    const house = wing(), original = structuredClone(house);
    expect(fitRooms(house, { ...body, stepRiseM: 0.05 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
    expect(house).toEqual(original);
  });

  it('joins the overhanging upper floor to its wall and keeps the stair opening', () => {
    const house: Wing = { ...wing(), d: 12, storeys: [3, 3], jetty: 0.28, upper: { name: 'frame', t: 0.17 } };
    const answer = fitRooms(house, body);
    if (!answer.ok) throw new Error(answer.error.kind);
    const slabs = answer.value.floors.filter(part => part.what === 'upper floor');
    expect(Math.min(...slabs.map(part => part.c[0] - part.half[0]))).toBeCloseTo(-0.11);
    expect(Math.max(...slabs.map(part => part.c[0] + part.half[0]))).toBeCloseTo(8.11);
    const flight = answer.value.stairs[0]!;
    const [xM, yM] = flight.points[Math.floor(flight.points.length / 2)]!;
    expect(slabs.some(part => Math.abs(part.c[0] - xM) < part.half[0] && Math.abs(part.c[1] - yM) < part.half[1])).toBe(false);
    expect(answer.value.rooms[1]!.widthM).toBeCloseTo(8.22);
  });
});

it('turns back across a full landing when a straight flight cannot fit the measured depth', () => {
  const house = { ...wing(), w: 6.5, d: 7, storeys: [3.1, 3, 3] };
  const answer = fitRooms(house, body);
  if (!answer.ok) throw new Error(JSON.stringify(answer.error));
  const { stairs, floors, rooms } = answer.value;
  expect(stairs).toHaveLength(2);
  for (const { points, widthM } of stairs) {
    expect(points.at(-1)![1]).toBeCloseTo(points[0]![1]);
    expect(points.at(-1)![0] - points[0]![0]).toBeCloseTo(widthM);
    const top = points.at(-1)![2];
    const slabs = floors.filter(part => Math.abs(part.c[2] + part.half[2] - top) < 1e-8);
    expect(slabs.length).toBeGreaterThan(0);
    for (const [i, [x, y, z]] of points.entries()) {
      if (i) expect(z - points[i - 1]![2]).toBeLessThanOrEqual(body.stepRiseM + 1e-8);
      if (i && i < points.length - 1) {
        expect(slabs.some(part => Math.abs(part.c[0] - x) < part.half[0] && Math.abs(part.c[1] - y) < part.half[1])).toBe(false);
      }
    }
  }
  expect(rooms.every(room => room.areaM2 >= body.minRoomM2)).toBe(true);
  expect(rooms.every(room => room.centreM[0] > house.wall.t + 2 * body.doorWidthM)).toBe(true);
  expect(fitRooms({ ...wing(), d: 4, storeys: [3, 3] }, body)).toMatchObject({ ok: false, error: { law: 'stairs' } });
});
