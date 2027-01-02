import { parsecM } from '../../../core/physics/constants';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import { spacing, TIDE } from '../../../universe/address/field';
import { WHOLE_UNIVERSE, type PlaceKey } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { keyOf } from '../../../universe/rows';
import type { Moment } from '../../../universe/time/clock';
import type { GalaxyNear, WebAround } from '../../../universe/web/gives';
import type { Inside, PlaceNode, Region } from '../tree';
import { galaxyNode } from './galaxy';

const MPC_M = parsecM * 1e6;
const MOST_GALAXIES = 200;
// source: measured here, the home galaxy of seed one stands 15 Mpc from its cell; flows carry none much further than four times that
const MOST_CARRIED_MPC = 64;

export function webNode(take: Take, moment: Moment, anchor: PlaceKey): PlaceNode {
  let around: Promise<Answer<WebAround>> | undefined;
  const web = (): Promise<Answer<WebAround>> => around ??= (async () => {
    const face = await take('web');
    return face.ok ? face.value.of({ address: anchor, moment }) : face;
  })();
  const galaxy = (near: GalaxyNear): PlaceNode => {
    const key = keyOf(near.address);
    return galaxyNode(take, moment, key, { name: 'Galaxy ' + key, atM: near.atMpc.map(x => x * MPC_M) as Vec3, haloMassSun: near.haloMassSun });
  };
  return {
    address: WHOLE_UNIVERSE, name: 'Web of galaxies', kind: 'web', brightness: 0, atM: [0, 0, 0], radiusM: 0,
    reachM: spacing(TIDE) * MPC_M, regional: true, axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]],
    async open({ centreM, radiusM }: Region): Promise<Answer<Inside>> {
      const found = await web();
      if (!found.ok) return found;
      const near = [...found.value.galaxies(centreM.map(x => x / MPC_M) as Vec3, radiusM / MPC_M, Infinity)]
        .sort((a, b) => b.haloMassSun - a.haloMassSun).slice(0, MOST_GALAXIES);
      return succeeded({ nodes: near.map(galaxy), paths: [], missing: [] });
    },
    async child(key: PlaceKey): Promise<Answer<PlaceNode>> {
      const address = catalogueAddress(key);
      if (!address.ok) return failed({ kind: 'nothing-there', address: key, what: 'a galaxy of the catalogue' });
      const found = await web();
      if (!found.ok) return succeeded(galaxyNode(take, moment, key, { name: 'Galaxy ' + key, atM: [0, 0, 0] }));
      const cellMpc = spacing(address.value.level), middle = address.value.cell.map(i => i * cellMpc) as Vec3;
      for (let reach = 2 * cellMpc; reach <= MOST_CARRIED_MPC; reach *= 2) {
        const near = found.value.galaxies(middle, reach, Infinity).find(near => keyOf(near.address) === key);
        if (near) return succeeded(galaxy(near));
      }
      return failed({ kind: 'nothing-there', address: key, what: 'a galaxy near its cell' });
    },
  };
}
