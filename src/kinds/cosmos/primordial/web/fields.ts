import type { FaceName } from '../../../../universe/address/faces';
import type { Common } from '../../../../universe/common';
import type { Cosmology } from '../../../../universe/cosmology';
import type { Sky } from '../../../../universe/catalogue/index';
import type { Moment } from '../../../../universe/time/clock';
import { firstLightAt } from '../../../../universe/time/afterglow';
import { neutralAt } from '../deep';
import { clusterComptonY, halosInChecked } from './map';

interface PrimordialFieldSite {
  readonly time: Moment;
  readonly source: {
    readonly how: Common;
    readonly cosmos: Cosmology;
    readonly sky: Sky;
  };
  readonly point: { readonly webMpc?: readonly [number, number, number] };
}

export interface PrimordialFieldDef {
  id: string;
  name: string;
  unit: string;
  scale: 'universe';
  family: 'physics';
  science: 'physics';
  range: readonly [number, number] | 'sample';
  colour: 'linear' | 'powers of ten';
  shape: 'epoch' | 'web';
  finest: string;
  cost: string;
  state: 'used';
  source: string;
  reads: readonly string[];
  faces?: readonly FaceName[];
  sample: (site: PrimordialFieldSite) => number | null;
}

function makeField(
  key: string,
  name: string,
  unit: string,
  shape: 'epoch' | 'web',
  range: readonly [number, number] | 'sample',
  colour: 'linear' | 'powers of ten',
  sample: (site: PrimordialFieldSite) => number | null,
  faces?: readonly FaceName[],
): PrimordialFieldDef {
  return {
    id: `universe.${key}`,
    name,
    unit,
    scale: 'universe',
    family: 'physics',
    science: 'physics',
    range,
    colour,
    shape,
    finest: shape === 'epoch' ? 'whole universe' : '0.5 Mpc',
    cost: shape === 'epoch' ? 'instant' : 'local halo scan',
    state: 'used',
    source: 'kinds/cosmos/primordial',
    reads: [],
    ...faces && { faces },
    sample,
  };
}

export const primordialFields: readonly PrimordialFieldDef[] = [
  makeField('firstLightTemperature', 'First light temperature', 'K', 'epoch', [0, 3500], 'linear', site => {
    const wall = firstLightAt(site.time, site.source.how);
    if (!wall.ok || !wall.value) return null;
    const distMpc = site.point.webMpc ? Math.hypot(...site.point.webMpc) : 0;
    const z = distMpc > 0 ? site.source.cosmos.redshiftAtComovingMpc(distMpc) : 0;
    return wall.value.observedTemperatureK * (1 + z);
  }),
  makeField('firstLightDistance', 'Distance to first light', 'Mpc', 'epoch', [0, 15000], 'linear', site => {
    const wall = firstLightAt(site.time, site.source.how);
    return wall.ok && wall.value ? wall.value.radiusMpc : null;
  }),
  makeField('neutralHydrogen', 'Neutral hydrogen share', 'share', 'epoch', [0, 1], 'linear', site => {
    const distMpc = site.point.webMpc ? Math.hypot(...site.point.webMpc) : 0;
    const z = distMpc > 0 ? site.source.cosmos.redshiftAtComovingMpc(distMpc) : 0;
    return z < 5 ? 0 : z > 15 ? 1 : neutralAt(z);
  }),
  makeField('comptonY', 'Cluster Compton-y', 'y', 'web', 'sample', 'powers of ten', site => {
    const at = site.point.webMpc;
    if (!at) return null;
    const corner: [number, number, number] = [at[0] - 16, at[1] - 16, at[2] - 16];
    const halos = halosInChecked(site.source.sky, corner, 32, 0);
    if (!halos.ok) return null;
    let ySum = 0;
    for (const h of halos.value) {
      const impact = Math.hypot(corner[0] + h.nowMpc[0] - at[0], corner[1] + h.nowMpc[1] - at[1], corner[2] + h.nowMpc[2] - at[2]);
      if (impact < 5 * h.r200Mpc) ySum += clusterComptonY(h.massSolar, 0, impact, site.source.cosmos).y;
    }
    return ySum;
  }, ['web']),
];
