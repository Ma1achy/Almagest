import { alongAxes } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { dot, unit, type Vector3 } from '../../../../core/math/vec';
import { cie } from '../../../../core/physics/light/cie';
import { bandFromUm } from '../../../../core/physics/light/spectrum/bands';
import { broken, failed, succeeded } from '../../../../core/result';
import { localEastNorth } from '../../../../makers/land/weather/math';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { Answer, Spot } from '../../../../universe/address/faces';
import type { AirLamp } from '../../../../universe/systems/air/gives';
import { skyBandsUm } from './bands';

function bandAt(um: number) {
  // source: sky-light wavelengths given to the nearest nm.
  const band = bandFromUm(um - 0.0005, um + 0.0005, 'sky-' + um);
  return band.ok ? band.value : broken('The visible sky bands must lie in the spectrum.');
}

export interface Lighting {
  lamps: AirLamp[];
  albedo: number[];
  oxygenCdM2: number;
  nightWm2SrUm: number[];
}

export function skyLighting(light: LightOf, spot: Spot, oxygen: boolean, toBall?: Vector3): Answer<Lighting> {
  const onBall = (v: Readonly<Vector3>) => toBall ? unit(alongAxes([...v], toBall)) : v;
  const up = onBall(spot.direction), { east, north } = localEastNorth([...up]);
  const lamps = new Map<string, AirLamp & { fluxWm2Um: number[] }>();
  const albedo: number[] = [];
  const nightWm2SrUm: number[] = [];
  for (const [index, um] of skyBandsUm.entries()) {
    const band = bandAt(um);
    const absorbed = light.takes(band);
    if (!absorbed.ok) return absorbed;
    albedo.push(absorbed.value.reflected);
    const outside = light.sources(band);
    if (!outside.ok) return outside;
    const widthUm = band.umHi - band.umLo;
    // source: isotropic sky background radiance = diffuse irradiance / (4 pi * bandwidth).
    nightWm2SrUm.push(Math.max(0, outside.value.background.totalIrradianceWm2) / (4 * Math.PI * widthUm));
    const local = light.sources(band, spot);
    if (!local.ok) return local;
    const directions = [...local.value.strong, ...local.value.hidden];
    for (const source of outside.value.strong) {
      const here = directions.find(s => s.id === source.id) ?? source;
      const d = onBall(here.direction);
      const lamp = lamps.get(source.id) ?? {
        id: source.id, eastNorthUp: [dot(d, east), dot(d, north), dot(d, up)],
        radiusRad: here.angularHalfWidthRad, reflected: source.isEcho, fluxWm2Um: skyBandsUm.map(() => 0),
      };
      // source: inverse square dilution between the body centre and the observer. The sky march accounts for the horizon and extinction.
      const ratio = source.distanceM / here.distanceM;
      lamp.fluxWm2Um[index] = source.irradianceWm2 * ratio * ratio / widthUm;
      lamps.set(source.id, lamp);
    }
  }
  const power = (lamp: AirLamp) => lamp.fluxWm2Um.reduce((total, value) => total + value, 0);
  const sorted = Array.from(lamps.values()).sort((a, b) => power(b) - power(a));
  if (!sorted.length) return failed({ kind: 'part-not-in-yet', what: 'resolved sources above the atmosphere' });
  let oxygenCdM2 = 0;
  if (oxygen) {
    const column = light.at(spot);
    if (!column.ok) return column;
    // source: Chamberlain 1961, [O I] 557.7 nm. CIE photopic efficacy, 683 lm/W, isotropic emission.
    const line = column.value.gives(bandAt(0.5577));
    if (!line.ok) return line;
    for (const part of line.value.parts) if (part.name === 'Upper-atmosphere airglow')
      oxygenCdM2 += 683 * cie(0.5577)[1] * part.watts / (4 * Math.PI * line.value.areaM2);
  }
  return succeeded({ lamps: sorted, albedo, oxygenCdM2, nightWm2SrUm });
}
