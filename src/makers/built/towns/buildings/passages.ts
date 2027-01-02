import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Building } from './gives';

export function passagesOf({ rooms, doors, stairs, entrance }: Pick<Building, 'rooms' | 'doors' | 'stairs' | 'entrance'>): readonly (readonly Vec3[])[] {
  const centres = new Map(rooms.map(room => [room.id, room.centreM]));
  return [
    ...doors.map(door => [
      ...door.from === 'outside' && entrance ? entrance.slice(0, -1) : [centres.get(door.from)],
      door.atM, centres.get(door.to),
    ].filter(point => point !== undefined)),
    ...stairs.map(stair => [centres.get(stair.from), ...stair.points, centres.get(stair.to)].filter(point => point !== undefined)),
  ];
}
