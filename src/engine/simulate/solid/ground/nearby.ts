import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../universe/address/faces';
import type { ContactGround, LandContact } from '../gives';
import { len, sub } from '../geometry/vec';
import type { Ground } from './triangles';

export function holdNearby(contact: ContactGround, ground: Ground) {
  const leadM = ground.side * ground.cellM;
  let held: { centreM: Vec3; reachM: number; land: LandContact } | undefined;
  return (centreM: Vec3, reachM: number): Answer<LandContact> => {
    if (!held || len(sub(centreM, held.centreM)) + reachM > held.reachM) {
      const spanM = reachM + leadM;
      const read = contact.nearby(centreM, spanM);
      if (!read.ok) return read;
      held = { centreM, reachM: spanM, land: read.value };
    }
    const { groups, caves, movers } = held.land;
    return {
      ok: true,
      value: {
        groups: groups.filter(group => len(sub(centreM, group.c)) <= reachM + group.r),
        caves: caves.filter(cave => len(sub(centreM, cave.c)) <= reachM + cave.r),
        movers,
      },
    };
  };
}
