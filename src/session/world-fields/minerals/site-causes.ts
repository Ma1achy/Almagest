import { len, sub } from '../../../core/math/vec';
import { solveBodyEnvironment, type BodyEnvironment } from '../../../makers/cosmos/magnetism/face';
import { plateNode, plateVelocityMmYr, VENT_ROW, type Crust as CrustGrid } from '../../../makers/land/planet-sites/living/crust';
import type { CrustPlace, PlateEdge } from '../../../makers/land/planet-sites/living/gives';
import type { HostMagnetism } from '../../../makers/land/minerals';
import { places } from '../../../universe/systems/orbits/orbit';
import type { Body, StarSystem } from '../../../universe/systems/record';
import { YEAR_S, type Moment } from '../../../universe/time/clock';

export type WorldMagnetism = Extract<BodyEnvironment, { readonly kind: 'world' }>;

const EDGES: readonly PlateEdge[] = ['none', 'spreading', 'meeting', 'sliding'];
const MM_YR_TO_MS = 1e-3 / YEAR_S;
const magCache = new WeakMap<Body, { time: Moment; env: WorldMagnetism | undefined }>();

export function worldMagnetismFor(system: StarSystem, body: Body, time: Moment): WorldMagnetism | undefined {
  const kept = magCache.get(body);
  if (kept?.time === time) return kept.env;
  const solved = solveBodyEnvironment(system, body.id, time);
  const env = solved.ok && solved.value.kind === 'world' ? solved.value : undefined;
  magCache.set(body, { time, env });
  return env;
}

export function hostMagnetismForBody(
  system: StarSystem,
  body: Body,
  time: Moment,
  whereMap?: ReadonlyMap<string, readonly [number, number, number]>,
): HostMagnetism | undefined {
  if (body.kind !== 'moon' || !body.about) return undefined;
  const host = system.bodies.find(b => b.id === body.about);
  if (!host || (host.make !== 'giant' && host.make !== 'neptune')) return undefined;
  const hostEnv = worldMagnetismFor(system, host, time);
  if (!hostEnv) return undefined;
  const where = whereMap ?? places(system, time);
  const moonPos = where.get(body.id), hostPos = where.get(host.id);
  const rel: [number, number, number] = moonPos && hostPos
    ? sub(moonPos, hostPos)
    : [body.orbit?.a ?? host.radius * 6, 0, 0];
  return {
    dipoleSurfaceT: hostEnv.field.surfaceEquatorialDipoleT,
    orbitRadii: len(rel) / Math.max(1, hostEnv.field.radiusM),
    beltDoseSvYr: hostEnv.belts.doseAtPointSvYr(rel),
  };
}

export function crustFromGrid(crust: CrustGrid, radiusM: number, dir: readonly [number, number, number]): CrustPlace {
  const up: [number, number, number] = [dir[0], dir[1], dir[2]];
  const center = plateNode(crust.n, up);
  const drift = plateVelocityMmYr(crust, radiusM, up);
  let nearVent = false;
  for (let row = 0; row < crust.vents.length; row += VENT_ROW) {
    const radius = crust.vents[row + 6]!;
    if (crust.vents[row + 5] === 3 || radius <= 0) continue;
    const dx = up[0] - crust.vents[row]!, dy = up[1] - crust.vents[row + 1]!, dz = up[2] - crust.vents[row + 2]!;
    if (Math.hypot(dx, dy, dz) * radiusM <= radius) {
      nearVent = true;
      break;
    }
  }
  const floorAge = crust.floorAge[center]!;
  return {
    edge: EDGES[crust.edge[center]!] ?? 'none',
    edgeM: crust.edgeKm[center]! * 1000,
    heatWm2: crust.heat[center]!,
    crustMyr: floorAge < 0 ? crust.built[center]! : floorAge,
    continental: floorAge < 0,
    driftMS: [drift[0] * MM_YR_TO_MS, drift[1] * MM_YR_TO_MS, drift[2] * MM_YR_TO_MS],
    nearVent,
  };
}
