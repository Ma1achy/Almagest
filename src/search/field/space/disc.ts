import { birthDiscGrainMix, systemAt } from '../../../universe/births/face';
import { elements, totalMass } from '../../../universe/elements';
import { discAt } from '../../../universe/systems/orbits/birth-disc';
import { condensates } from '../../../universe/systems/orbits/condensation';
import { lineKey } from '../../../universe/systems/discs/fronts';
import { AU } from '../../../universe/systems/record';
import { entries, log, share } from '../../field.ts';
import type { FieldSite } from '../site';

const disc = entries('system', 'system', 'one birth disc', 'one record', 'birthDisc → feedSeeds');
const local = entries('system', 'space', 'disc radius', 'one annulus', 'grainsAt → discAt and gather');
const birth = (s: FieldSite) => s.system()?.discs?.[s.orbitHost()!];
function radiusAuAt(s: FieldSite): number | undefined {
  const centre = s.where()?.get(s.orbitHost()!);
  if (!centre || !s.point.systemM) return undefined;
  const r = Math.hypot(...s.point.systemM.map((v, i) => v - centre[i]!)) / AU;
  return r > 0 ? r : undefined;
}
function at(s: FieldSite) {
  const model = birth(s), radiusAu = radiusAuAt(s);
  return model && radiusAu ? discAt(model, radiusAu) : undefined;
}
function grainAt(s: FieldSite) {
  const model = birth(s), radiusAu = radiusAuAt(s);
  return model && radiusAu ? birthDiscGrainMix(model, radiusAu).profile : undefined;
}
function liveHostDisc(s: FieldSite) {
  const sys = s.system(), hostId = s.orbitHost();
  if (!sys || !hostId) return undefined;
  const snap = systemAt({ kind: 'spec', spec: sys.spec, how: s.address.how }, s.time);
  return snap.ok ? snap.value.discs.find(d => d.hostId === hostId) : undefined;
}
const causes = ['system.host', 'system.age'];
const fronts = condensates.map(key => 'system.' + key + 'Line');
const labels = {
  rock: 'Rock freezing line', sulphide: 'Iron sulphide line', soot: 'Soot line',
  water: 'Water snow line', ammonia: 'Ammonia snow line', co2: 'Carbon dioxide snow line',
  methane: 'Methane snow line', co: 'Carbon monoxide snow line', nitrogen: 'Nitrogen snow line',
};
export const discFields = [
  disc('physics', 'discAge', 'Age at assembly', 'Myr', s => birth(s)?.ageMyr, ['system.age']),
  disc('physics', 'discLifetime', 'Gas disc lifetime', 'Myr', s => liveHostDisc(s)?.lifetimeMyr, causes),
  disc('generation', 'discGaps', 'Planet-carved disc gaps', 'count', s => liveHostDisc(s)?.gaps.length ?? 0, ['system.age', 'system.planet']),
  disc('physics', 'settling', 'Outer limit for grains to settle', 'AU', s => birth(s)?.settlingAu, ['star.Fe', 'star.H'], log),
  disc('physics', 'discMass', 'Birth disc mass', 'kg', s => birth(s)?.massKg, causes, log),
  disc('physics', 'discScale', 'Disc scale length', 'AU', s => birth(s)?.scaleAu, ['system.discAge']),
  ...condensates.map(key => disc('chemistry', key + 'Line', labels[key], 'AU',
    s => birth(s)?.[lineKey(key)], causes, log)),
  local('physics', 'discHeat', 'Birth disc temperature', 'K', s => at(s)?.temperatureK, ['system.waterLine'], log),
  local('physics', 'discDensity', 'Gas and dust column', 'kg/m²', s => at(s)?.surfaceKgM2, ['system.discMass', 'system.discScale'], log),
  local('physics', 'pressure', 'Midplane gas pressure', 'Pa', s => at(s)?.pressurePa,
    ['system.discDensity', 'system.discHeat', 'system.host', 'system.gasH', 'system.gasHe'], log, true),
  local('physics', 'maxGrain', 'Maximum grain radius', 'mm', s => grainAt(s)?.maxGrainRadiusMm, ['system.discDensity', 'system.waterLine'], log),
  local('chemistry', 'pebbleShare', 'Mass share in settled pebbles', 'share', s => grainAt(s)?.pebbleShare, ['system.maxGrain'], share),
  local('physics', 'pebbleHeight', 'Pebble vertical scale height', 'AU', s => grainAt(s)?.pebbleScaleHeightAu, ['system.maxGrain', 'system.discHeat'], log),
  local('chemistry', 'elements', 'Condensed mass', 'disc mass share', s => {
    const ring = at(s);
    return ring && totalMass(ring.solid);
  }, elements.map(e => 'system.solid' + e), log),
  ...elements.flatMap(e => (['solid', 'gas'] as const).map(phase =>
    local('chemistry', phase + e, e + (phase === 'gas' ? ' in vapour' : ' in grains'), 'disc mass share',
      s => at(s)?.[phase][e], ['star.' + e, ...fronts], log))),
];
