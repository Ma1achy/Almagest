import { succeeded } from '../../../core/result';
import { WAY_BASE_LIST, type WayParts } from '../../../makers/built/ways/record';

function movement({ land, water, climb, air, burrow, inside, space }: WayParts) {
  return { land: land.enabled, wade: water.canWade, swim: water.canSwim, climb: climb.enabled,
    fly: air.enabled, burrow: burrow.enabled, inside: inside.canEnterBuildings, space: space.enabled };
}

export const wayBases = () => succeeded({
  bases: WAY_BASE_LIST.map(({ id, name, parts }) => ({ id, name, moves: movement(parts) })),
});
