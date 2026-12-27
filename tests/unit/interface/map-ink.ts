import { mapColours, trail } from '../../../src/ui/map-colours';
import type { MapKind } from '../../../src/session/system-map';
import type { Engine } from '../../../src/ui/engine';

export const inks = (e: Engine, kind: MapKind) => new Set(e.systemMap()!.orbits.filter(o => o.kind === kind).flatMap(o => trail(mapColours(e).get(o.id)!)));
export { mapColours, trail };
