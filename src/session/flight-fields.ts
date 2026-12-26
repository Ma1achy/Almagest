import { convert } from '../core/frames';
import { evalLocalGalaxyDensity3D } from '../makers/galaxy/subsystems/camera-starfield';
import { mpcOf, type Sky } from '../universe/catalogue';
import type { FlightStep } from './flight-frame';
import type { RouteStars } from './universe-flight';
import { systemMap } from './system-map';

export function flightField(sky: Sky, stars: RouteStars, step: FlightStep) {
  const { view, galaxy, visit, eye, moment } = step;
  if (view === 'galaxy forms' && galaxy) {
    const { kind, bulge, discScale, bulgeRadius } = galaxy.record.galaxy;
    return { form: kind, bulge, discScaleKpc: discScale, bulgeRadiusKpc: bulgeRadius };
  }
  if (view === 'density' && !galaxy) {
    const atMpc = mpcOf(eye);
    return { atMpc, densityOverMean: sky.densityAt(atMpc) };
  }
  if (galaxy && (view === 'density' || view === 'dust' || view === 'gas')) {
    const point = convert(eye, galaxy.frame).offset;
    const { ctx } = stars.get(galaxy.frame.id)!;
    if (view === 'density') return { pointScene: point, ...evalLocalGalaxyDensity3D(ctx, ...point) };
    const { gas } = ctx;
    if (!gas) return;
    if (view === 'dust') return { pointScene: point, dustSunPc3: gas.dustRho(...point) };
    return { pointScene: point, atomicSunPc3: gas.rho('HI', ...point), molecularSunPc3: gas.rho('H2', ...point) };
  }
  if (!visit) return;
  if (view === 'orbits' || view === 'zones') {
    const { orbits, belts } = systemMap(visit.system, moment);
    return view === 'orbits' ? { orbits } : belts.length ? { belts } : undefined;
  }
  const site = visit.site;
  if (!site) return;
  if (view === 'height') return { heightM: site.heightM };
  if (view === 'warmth' && site.climate) return { warmthK: site.climate.T };
  if (view === 'rain' && site.climate) return { rainMYear: site.climate.R };
  if (view === 'matter') return { matter: site.names.map((name, i) => ({ name, share: site.soil.share[i]! })) };
  if (view === 'where things stand' && site.climate) return { grass: site.climate.grass, wood: site.climate.wood };
}
