import { elements, totalMass } from '../universe/elements';
import { discAt } from '../universe/systems/birth-disc';
import { AU } from '../universe/systems/record';
import { entries, log } from './field';
import type { FieldSite } from './field-site';

const disc = entries('system', 'system', 'one birth disc', 'one record', 'birthDisc → feedSeeds');
const local = entries('system', 'space', 'disc radius', 'one annulus', 'discAt → gather');
const birth = (s: FieldSite) => s.system()?.discs?.[s.orbitHost()!];
function at(s: FieldSite) {
  const centre = s.where()?.get(s.orbitHost()!), model = birth(s);
  if (!centre || !model || !s.point.systemM) return;
  const radiusAu = Math.hypot(...s.point.systemM.map((v, i) => v - centre[i]!)) / AU;
  return radiusAu > 0 ? discAt(model, radiusAu) : undefined;
}
const causes = ['system.host', 'system.age'];
const fronts = ['system.rockLine', 'system.waterLine', 'system.coLine'];
export const discFields = [
  disc('physics', 'discAge', 'Age at assembly', 'Myr', s => birth(s)?.ageMyr, ['system.age']),
  disc('physics', 'settling', 'Outer limit for grains to settle', 'AU', s => birth(s)?.settlingAu, ['star.Fe', 'star.H'], log),
  disc('physics', 'discMass', 'Birth disc mass', 'kg', s => birth(s)?.massKg, causes, log),
  disc('physics', 'discScale', 'Disc scale length', 'AU', s => birth(s)?.scaleAu, ['system.discAge']),
  disc('chemistry', 'rockLine', 'Rock freezing line', 'AU', s => birth(s)?.rockLineAu, causes, log),
  disc('chemistry', 'waterLine', 'Water snow line', 'AU', s => birth(s)?.waterLineAu, causes, log),
  disc('chemistry', 'coLine', 'Carbon monoxide snow line', 'AU', s => birth(s)?.coLineAu, causes, log),
  local('physics', 'discHeat', 'Birth disc temperature', 'K', s => at(s)?.temperatureK, ['system.waterLine'], log),
  local('physics', 'discDensity', 'Gas and dust column', 'kg/m²', s => at(s)?.surfaceKgM2, ['system.discMass', 'system.discScale'], log),
  local('physics', 'pressure', 'Midplane gas pressure', 'Pa', s => at(s)?.pressurePa,
    ['system.discDensity', 'system.discHeat', 'system.host', 'system.gasH', 'system.gasHe'], log, true),
  local('chemistry', 'elements', 'Condensed mass', 'disc mass share', s => {
    const ring = at(s);
    return ring && totalMass(ring.solid);
  }, elements.map(e => 'system.solid' + e), log),
  ...elements.flatMap(e => (['solid', 'gas'] as const).map(phase =>
    local('chemistry', phase + e, e + (phase === 'gas' ? ' in vapour' : ' in grains'), 'disc mass share',
      s => at(s)?.[phase][e], ['star.' + e, ...fronts], log))),
];
