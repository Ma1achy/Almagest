import type { AirWindowsRecord } from '../records';
import { exp, expm1 } from '../../../../core/math/det';
import { phaseCs } from '../../../../core/physics/light/phase.twin';
import { dot, len, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import { bandAroundUm } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked } from '../../../../universe/address/faces';
import { stars, type Body, type StarSystem } from '../../../../universe/systems/record';
import { airScaleM, airTakes } from '../adapters/air';
import { airColumn } from '../adapters/system';
import type { Incident, LightOf, SunBeam } from '../gives';
import { defaultContactOcclusion } from '../sources';
import { lightAnswer } from './answer';
import type { orbitSources } from './orbits';
import { pathsTo } from './paths';
import { sourcesForPlace } from './place';

import { lampChannels } from './channels';
import { daylightAt, type Lamp, type Illumination, type Daylight } from './daylight';

export function incidentAt({ address, moment }: PlaceAsked, system: StarSystem, body: Body, centre: Vector3,
  local: (v: Readonly<Vector3>) => Vector3,
  orbit: () => ReturnType<typeof orbitSources>) {
  function illuminate(bands: Bands): Answer<Illumination> {
    const { candidates, observerVelocityMS } = orbit();
    const paths = lightAnswer(pathsTo(candidates, centre, moment, observerVelocityMS, body.id));
    if (!paths.ok) return paths;
    const occluders = paths.value.occluders.map(o => ({ ...o, positionM: local(sub(o.positionM, centre)) }));
    const lamps: Lamp[] = [];
    for (const star of stars(system)) {
      if (star.id === body.id) continue;
      const candidate = candidates.find(c => c.id === star.id);
      const disc = occluders.find(o => o.id === star.id);
      if (!candidate || !disc) return failed({ kind: 'nothing-there', address, what: 'stellar disc ' + star.id });
      const channels = lampChannels(bands, (_, restUm, index) => {
        const window = lightAnswer(bandAroundUm(restUm, bands.widths?.[index] ?? undefined));
        if (!window.ok) return window;
        const source = lightAnswer(sourcesForPlace({ moment, band: window.value, observerPositionM: centre,
          observerVelocityMS, candidates: [candidate] }));
        if (!source.ok) return source;
        // source: Liouville invariant I_nu / nu^3 and the AB flux density of a nanomaggy.
        const flux = source.value.strong.reduce((sum, s) => sum + s.spectralFluxWm2Hz, source.value.background.spectralFluxWm2Hz);
        return succeeded(flux / W_M2_HZ_PER_NMGY / (1 + bands.z) ** 3);
      });
      if (!channels.ok) return channels;
      lamps.push({ ...disc, channels: channels.value });
    }
    return lamps.length ? succeeded({ lamps, occluders }) : failed({ kind: 'nothing-there', address, what: 'illuminating star' });
  }

  const air = body.air > 0 && body.mix ? airColumn(address, body, body.mix.gases, 0, 1) : undefined;
  return surfaceBeams(moment, body.radius, air, bands => body.air > 0 && !air
    ? failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' }) : illuminate(bands));
}

export function surfaceBeams(moment: PlaceAsked['moment'], radius: number, air: AirWindowsRecord | undefined,
  illuminate: (bands: Bands) => Answer<Illumination>) {
  const held = new WeakMap<Bands, Answer<Illumination>>();
  function field(bands: Bands) {
    const sky = held.get(bands) ?? illuminate(bands);
    held.set(bands, sky);
    return sky;
  }

  const tables = new WeakMap<Bands, Answer<Daylight>>();
  function daylight(bands: Bands): Answer<Daylight> {
    const table = tables.get(bands);
    if (table) return table;
    const sky = field(bands);
    if (!sky.ok) return sky;
    const made = daylightAt(radius, air, sky.value);
    tables.set(bands, made);
    return made;
  }

  const incident: LightOf['incident'] = ({ direction, heightM = 0, cellM, eyeM, horizonSine }, bands): Answer<Incident> => {
    if (!(len(direction) > 0 && Number.isFinite(len(direction)) && cellM > 0 && Number.isFinite(cellM) && Number.isFinite(heightM) && (!eyeM || Number.isFinite(len(eyeM)))))
      return failed({ kind: 'outside-law', law: 'light', says: 'Give a direction, height and positive cell width in metres' });
    const sky = field(bands);
    if (!sky.ok) return sky;
    const normal = unit(direction), radiusM = radius + heightM, observerPositionM = scale(normal, radiusM);
    const column = air && { ...air, observerAltitudeM: heightM, areaM2: cellM ** 2 };
    const path = column && eyeM ? {
      transmission: [0, 0, 0] as Vector3, scatteredNmgySr: [0, 0, 0] as Vector3,
      ...airPath(observerPositionM, eyeM, airScaleM(column)),
    } : undefined;
    const beams: SunBeam[] = [], skyNmgy: Vector3 = [0, 0, 0];
    for (const lamp of sky.value.lamps) {
      const query = { observerPositionM, observerNormal: normal, observerBodyRadiusM: radiusM,
        sourceId: lamp.id, sourcePositionM: lamp.positionM, sourceRadiusM: lamp.radiusM, occluders: sky.value.occluders, moment };
      const seen = defaultContactOcclusion.visibility(query);
      const edge = seen.visibleShare && horizonSine?.(unit(sub(lamp.positionM, observerPositionM)));
      const local = edge ? defaultContactOcclusion.visibility({ ...query, horizonSine: edge }) : seen;
      const sun: Vector3 = [...local.effectiveDirection], directNmgy: Vector3 = [0, 0, 0];
      const zenithCosine = dot(normal, sun);
      // source: inverse square dilution from the body centre to the ground sample.
      const relative = (len(lamp.positionM) / len(sub(lamp.positionM, observerPositionM))) ** 2;
      for (const { index, band, fluxNmgy, weight } of lamp.channels) {
        const flux = relative * fluxNmgy;
        if (column) {
          const air = lightAnswer(airTakes({ ...column, zenithCosine }, band));
          if (!air.ok) return air;
          directNmgy[index]! += flux * air.value.letThrough;
          skyNmgy[index]! += flux * seen.visibleShare * air.value.spread;
          if (path) {
            const vertical = lightAnswer(airTakes(column, band));
            if (!vertical.ok) return vertical;
            const { opticalDepth, spread, reflected, asymmetryG } = vertical.value;
            const depth = opticalDepth * path.columns;
            if (!beams.length) path.transmission[index]! += weight * exp(-depth);
            if (depth > 0 && (spread || reflected)) {
              // source: single scattering in a slab, with the Cornette-Shanks phase function.
              const scattered = (spread + reflected) * expm1(-depth) / expm1(-opticalDepth);
              const phase = phaseCs(-dot(path.toEye, sun), asymmetryG ?? 0);
              path.scatteredNmgySr[index]! += flux * seen.visibleShare * air.value.letThrough * scattered * phase;
            }
          }
        } else directNmgy[index]! += flux;
      }
      beams.push({ sun, directNmgy, shadow: 1 - local.visibleShare, angularRadiusRad: seen.angularHalfWidthRad });
    }
    return succeeded({ ...beams[0]!, skyNmgy, ...path && { path }, ...beams.length > 1 && { others: beams.slice(1) } });
  };
  return { incident, daylight };
}

// source: line integral of an isothermal exponential density between two heights in a plane-parallel atmosphere.
function airPath(fromM: Vector3, eyeM: Vector3, scaleM: number) {
  const to = sub(eyeM, fromM), distanceM = len(to);
  const rise = Math.max(0, len(eyeM) - len(fromM)) / scaleM;
  return { columns: distanceM / scaleM * (rise ? -expm1(-rise) / rise : 1), toEye: distanceM ? unit(to) : to };
}
