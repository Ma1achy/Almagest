import { noteFault } from '../../core/workers/spawn';
import { failed, succeeded, type Result } from '../../core/result';
import { add, dot, len, scale, sub, unit, type Vector3 } from '../../core/math/vec';
import { addressRow, keyOf, mpcOf, NOW, placeOf, type Sky } from '../../universe/catalogue/index';
import { defaultCosmology } from '../../core/physics/cosmology';
import { spacing, TIDE } from '../../universe/address/field';
import { TILE, type GalaxyRecord } from '../../universe/interface';

// source: owner's opening field of 300 Mpc, centred on the first tide tile
export const webRadiusMpc = 150;
const pitchMpc = spacing(TIDE);
export const webCentreMpc = scale([1, 1, 1], TILE * pitchMpc / 2);

export const insideWeb = (r: GalaxyRecord) => len(sub(mpcOf(r.place), webCentreMpc)) <= webRadiusMpc;
export const virialMpc = (r: GalaxyRecord) => defaultCosmology().r200Kpc(r.galaxy.halo, r.galaxy.z) / 1000;

function crossing(sky: Sky, clusterMpc: Vector3, shape: 'filament' | 'void') {
  // source: universe/interface Wish.density and the smoothing length of Sky.squeezed
  const inside = (sample: ReturnType<Sky['squeezed']>) =>
    sample.shape === shape && (shape !== 'void' || sample.density < .3);
  const stepMpc = pitchMpc / 4;
  let bestMpc = 0, best;
  for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) for (let z = -5; z <= 5; z++) {
    const mid = add(clusterMpc, [x, y, z], pitchMpc);
    const sample = sky.squeezed(mid);
    if (!inside(sample)) continue;
    const along = sample.longest;
    const end = (sign: number) => {
      let p = mid;
      for (let i = 0; i < TILE / 2; i++) {
        const q = add(p, along, sign * stepMpc);
        if (!inside(sky.squeezed(q))) break;
        p = q;
      }
      return p;
    };
    const a = end(-1), b = end(1), spanMpc = len(sub(a, b));
    if (spanMpc <= bestMpc) continue;
    bestMpc = spanMpc;
    const toward = dot(sub(clusterMpc, mid), along) > 0;
    const [startMpc, endMpc] = toward === (shape === 'filament') ? [a, b] : [b, a];
    best = { startMpc, endMpc, midMpc: mid, spanMpc };
  }
  return best;
}

function smallGroup(sky: Sky, nearMpc: Vector3) {
  const hosts = sky.search({ logHost: [12, 13], satellite: false, reach: 24 }, placeOf(nearMpc), 24);
  for (const host of hosts) {
    const result = sky.recordNow(host, NOW.etaNow);
    if (!result.ok) { noteFault(result.error.message, keyOf(host)); continue; }
    const galaxy = result.value;
    if (!insideWeb(galaxy)) continue;
    const rows = sky.around(galaxy.place, virialMpc(galaxy), NOW);
    const members = Array.from({ length: rows.count }, (_, i) => addressRow(rows, i))
      .filter(a => keyOf({ ...a, path: a.path.slice(0, 1) }) === keyOf(host));
    if (members.length >= 3) return { galaxy, members };
  }
}

type Crossing = NonNullable<ReturnType<typeof crossing>>;
interface Route {
  filament: Crossing; cluster: GalaxyRecord; through: Vector3; voidPath: Crossing;
  group: NonNullable<ReturnType<typeof smallGroup>>;
}
type RouteFault = { kind: 'cluster' | 'filament' | 'void' | 'group'; message: string };
export function webRoute(sky: Sky): Result<Route, RouteFault> {
  // source: owner’s cluster threshold of 1e14 solar masses
  const [host] = sky.search({ logHost: [14, Infinity], satellite: false, reach: webRadiusMpc / 3 }, placeOf(webCentreMpc), 1);
  if (!host) return failed({ kind: 'cluster', message: 'A cluster is not in yet' });
  const result = sky.recordNow(host, NOW.etaNow);
  if (!result.ok) return failed({ kind: 'cluster', message: result.error.message });
  const cluster = result.value, centre = mpcOf(cluster.place);
  const filament = crossing(sky, centre, 'filament'), voidPath = crossing(sky, centre, 'void');
  if (!filament) return failed({ kind: 'filament', message: 'filament crossing not in yet' });
  if (!voidPath) return failed({ kind: 'void', message: 'void crossing not in yet' });
  const group = smallGroup(sky, voidPath.endMpc);
  if (!group) return failed({ kind: 'group', message: 'A group with companions is not in yet' });
  const through = unit(sub(centre, filament.endMpc));
  return succeeded({ filament, cluster, through, voidPath, group });
}
