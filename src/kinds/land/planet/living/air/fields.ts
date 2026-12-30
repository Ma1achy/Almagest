import { texelM } from '../../../../../core/math/geometry/cube';
import { succeeded } from '../../../../../core/result';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import { surfaceFault } from '../../../../../engine/simulate/matter/surface/fault';
import type { Answer, FaceName, PlaceAsked, Take } from '../../../../../universe/address/faces';

interface AirFieldSite {
  readonly point: { readonly dir?: readonly [number, number, number]; readonly groundLevel?: number };
  body(): { readonly radius: number } | undefined;
}

type AirFieldSample = (site: AirFieldSite) => number | string | null | undefined;

interface AirFieldEntry {
  id: string;
  name: string;
  unit: string;
  reads: readonly string[];
  faces: readonly FaceName[];
  family: 'physics';
  shape: 'globe';
  scale: 'planet';
  range: 'sample';
  colour: 'linear';
  state: 'used';
  finest: string;
  cost: string;
  source: string;
  from(asked: PlaceAsked, take: Take): Promise<Answer<AirFieldSample>>;
}

function columnField(id: string, name: string, unit: string, source: string,
  pick: (column: { scaleM: number; hazeOpticalDepth: number; dustOpticalDepth: number }) => number): AirFieldEntry {
  return {
    id, name, unit, reads: ['air'], faces: ['air'], family: 'physics', shape: 'globe', scale: 'planet',
    range: 'sample', colour: 'linear', state: 'used', finest: 'ground cell', cost: 'one weather column', source,
    async from(asked, take) {
      const air = await atPlace(take, 'air', asked);
      if (!air.ok) return air;
      const sample: AirFieldSample = ({ point, body }) => {
        const world = body();
        if (!world || !point.dir) return;
        const column = air.value.at({ direction: [point.dir[0], point.dir[1], point.dir[2]], cellM: texelM(world.radius, point.groundLevel ?? 0) });
        return column.ok ? pick(column.value) : surfaceFault(column.error);
      };
      return succeeded(sample);
    },
  };
}

export const airFields: AirFieldEntry[] = [
  columnField('planet.airScale', 'Air scale height', 'm', 'Air temperature, gravity and gas mixture', c => c.scaleM),
  columnField('planet.airHaze', 'Air haze optical depth', '1', 'World haze and local weather dust depth', c => c.hazeOpticalDepth + c.dustOpticalDepth),
];
