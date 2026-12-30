import { parcels, type ParcelReader } from './parcels';
import { len, scale, unit } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { CloudColumn } from '../../../../engine/render/volume/clouds/gives';
import type { Weather } from '../../../../makers/land/weather/gives';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { LightOf } from '../../../../makers/shared/light/gives';
import { weatherSurfaceM } from '../../../../makers/shared/particles/cover';
import type { Answer, Spot } from '../../../../universe/address/faces';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { diffuseReflection } from '../../../../engine/render/volume/clouds/scattering';
import { reflectedBeams } from './echoes';
import { overRelief } from './relief';
import { condensate } from './condensate';

export function openColumn(weather: Weather, waters: Answer<Waters>, light: Answer<Pick<LightOf, 'incident'> & Partial<Pick<LightOf, 'sources'>>>, seed: number, spot: Spot,
  nearby: NonNullable<CloudColumn['nearby']>, read?: ParcelReader, resolve = overRelief): Answer<CloudColumn> {
  const { direction, cellM } = spot;
  const distance = len(direction);
  if (!(distance > 0 && cellM > 0 && Number.isFinite(distance + cellM)))
    return failed({ kind: 'outside-law', law: 'cloud column', says: 'Give a finite direction and a positive width in metres.' });
  const up = unit(direction, distance);
  const air = weather.at({ direction: up, cellM, heightM: 0 }, 'sustained');
  if (!air.ok) return air;
  const { sky, radiusM, giant, lift } = air.value;
  if (!(radiusM > 0)) return failed({ kind: 'part-not-in-yet', what: 'atmospheric reference radius' });
  let groundM = 0, surfaceReflection: number | undefined;
  if (!giant) {
    if (!waters.ok) return waters;
    const water = waters.value.at({ direction: up, cellM });
    if (!water.ok) return water;
    groundM = weatherSurfaceM(water.value);
    const { surfacePresent, liquidRecord, iceCoverShare } = water.value;
    if (surfacePresent && liquidRecord) surfaceReflection = diffuseReflection(liquidRecord.refractiveIndex) * (1 - iceCoverShare);
  }
  const surfaceM = radiusM + groundM;
  const local = resolve(air.value, { direction: up, cellM }, waters.ok ? waters.value : undefined, groundM);
  if (!local.ok) return local;
  const forms = parcels(local.value, read);
  const spans = forms.map(({ baseM, topM }) => [baseM, topM] as const);
  const { precipitation } = sky;
  if (precipitation.kind !== 'none' || precipitation.virga) spans.push([0, precipitation.cloudBaseM]);
  const edges = new Set([0, ...spans.flat()]);
  const topM = Math.max(...edges);
  for (const edge of [lift.freezingLevelM, lift.glaciationLevelM, lift.equilibriumM]) if (edge < topM) edges.add(edge);
  const boundariesM = [...edges].filter(edge => edge >= 0).sort((a, b) => a - b);
  const echoes = new WeakMap<Bands, ReturnType<typeof reflectedBeams>>();
  return succeeded({
    surfaceReflection, up, surfaceM, topM, cellM, boundariesM,
    fogDepthM: local.value.sky.fog.depthM,
    varying: !!read || !!sky.fog.flow || sky.sheets.some(sheet => sheet.wave),
    nearby,
    floorM: !giant && sky.fog.depthM > 0 && waters.ok ? spot => {
      const local = waters.value.at(spot);
      return local.ok ? succeeded(weatherSurfaceM(local.value) - groundM) : local;
    } : undefined,
    empty: (lowM, highM) => !spans.some(([base, top]) => lowM < top && highM > base),
    sample: (lowM, highM, direction = up, widthM = cellM) =>
      condensate(local.value, { seed, cellM: widthM, surfaceM: scale(direction, surfaceM) }, lowM, highM, forms),
    incident(heightM, bands, eyeM) {
      if (!light.ok) return light;
      const incident = light.value.incident({ direction: up, cellM, heightM: heightM + groundM, eyeM }, bands);
      if (!incident.ok) return incident;
      const { others = [] } = incident.value;
      const { sources } = light.value;
      // a named design lists its suns alone, and no body that hands their light on
      if (!sources || [incident.value, ...others].some(beam => beam.shadow < 1)) return incident;
      const reflected = echoes.get(bands) ?? reflectedBeams({ sources }, { direction: up, cellM, heightM: groundM + topM / 2 }, bands);
      echoes.set(bands, reflected);
      if (!reflected.ok) return reflected;
      return succeeded({ ...incident.value, others: [...others, ...reflected.value], echoes: reflected.value.length });
    },
  });
}
