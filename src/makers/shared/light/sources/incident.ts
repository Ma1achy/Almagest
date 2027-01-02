import { figureOfBody } from '../../../cosmos/strange/of-body';
import { altitudeOver, levelUp, placedOver, type Datum } from '../../../land/planet-sites/land/ground/datum-radius';
import { airPath, finiteColumn } from './air-path';
import type { AirWindowsRecord } from '../records';
import { phaseCs } from '../../../../core/physics/light/phase.twin';
import { dot, len, sub, unit, type Vector3 } from '../../../../core/math/vec';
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
import { airLightAsk, heldAirLight, skyShares, type AirLightAsk } from './sky-share';
import { visibleBands } from '../../../../core/physics/matter/substances/paint';
import { daylightAt, type Lamp, type Illumination, type Daylight } from './daylight';

export function incidentAt({ address, moment }: PlaceAsked, system: StarSystem, body: Body, centre: Vector3,
  local: (v: Readonly<Vector3>) => Vector3,
  orbit: () => ReturnType<typeof orbitSources>) {
  function illuminate(bands: Bands): Answer<Illumination> {
    const { candidates, observerVelocityMS } = orbit();
    const paths = lightAnswer(pathsTo(candidates, centre, moment, observerVelocityMS, body.id));
    if (!paths.ok) return paths;
    const occluders = paths.value.occluders.map(o => ({ ...o, positionM: local(sub(o.positionM, centre)), ...o.stretch && { stretch: local(o.stretch) } }));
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
          observerId: body.id, observerVelocityMS, candidates: [candidate] }));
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
    ? failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' }) : illuminate(bands), () => figureOfBody(system, body));
}

let pictured: Bands = visibleBands;

export function surfaceBeams(moment: PlaceAsked['moment'], radius: number, air: AirWindowsRecord | undefined,
  illuminate: (bands: Bands) => Answer<Illumination>, figure: () => Datum | undefined = () => undefined) {
  const held = new WeakMap<Bands, Answer<Illumination>>();
  function field(bands: Bands) {
    const sky = held.get(bands) ?? illuminate(bands);
    held.set(bands, sky);
    return sky;
  }

  const tables = new WeakMap<Bands, Answer<Daylight>>();
  function daylight(bands: Bands): Answer<Daylight> {
    pictured = bands;
    const table = tables.get(bands);
    if (table) return table;
    const sky = field(bands);
    if (!sky.ok) return sky;
    const made = daylightAt(radius, air, sky.value);
    tables.set(bands, made);
    return made;
  }

  function airLights(bands: Bands = pictured): Answer<AirLightAsk[]> {
    const sky = air ? field(bands) : succeeded({ lamps: [] });
    if (!sky.ok) return sky;
    const asks: AirLightAsk[] = [];
    for (const { channels } of sky.value.lamps) {
      const ask = airLightAsk(radius, air!, channels.map(({ band }) => band));
      if (!ask.ok) return ask;
      if (!heldAirLight(ask.value.key)) asks.push(ask.value);
    }
    return succeeded(asks);
  }

  const dusks = new WeakMap<Bands, Map<string, ReturnType<typeof skyShares>>>();
  function duskOf(bands: Bands, lamp: Lamp, column: AirWindowsRecord) {
    const held = dusks.get(bands) ?? new Map<string, ReturnType<typeof skyShares>>();
    dusks.set(bands, held);
    const made = held.get(lamp.id) ?? skyShares(radius, column, lamp.channels.map(({ band }) => band));
    held.set(lamp.id, made);
    return made;
  }

  // source: OURS, what asks only where the star stands does not wait for the light of dusk, .2 s of each hand
  const sunAt: NonNullable<LightOf['sunAt']> = ({ direction, heightM = 0 }) => {
    const sky = field(pictured);
    if (!sky.ok) return sky;
    const world = { radiusM: radius, land: { datum: figure() } }, way = unit(direction), observerPositionM = placedOver(world, way, heightM), lamp = sky.value.lamps[0]!;
    const seen = defaultContactOcclusion.visibility({ observerPositionM, observerNormal: levelUp(world, way), observerBodyRadiusM: len(observerPositionM),
      sourceId: lamp.id, sourcePositionM: lamp.positionM, sourceRadiusM: lamp.radiusM, occluders: sky.value.occluders, moment });
    return succeeded([...seen.effectiveDirection]);
  };

  const incident: LightOf['incident'] = ({ direction, heightM = 0, cellM, eyeM, horizonSine }, bands): Answer<Incident> => {
    if (!(len(direction) > 0 && Number.isFinite(len(direction)) && cellM > 0 && Number.isFinite(cellM) && Number.isFinite(heightM) && (!eyeM || Number.isFinite(len(eyeM)))))
      return failed({ kind: 'outside-law', law: 'light', says: 'Give a direction, height and positive cell width in metres' });
    const sky = field(bands);
    if (!sky.ok) return sky;
    const world = { radiusM: radius, land: { datum: figure() } }, way = unit(direction), normal = levelUp(world, way), observerPositionM = placedOver(world, way, heightM), radiusM = len(observerPositionM);
    const column = air && { ...air, observerAltitudeM: heightM, areaM2: cellM ** 2 };
    const path = column && eyeM ? {
      transmission: [0, 0, 0] as Vector3, scatteredNmgySr: [0, 0, 0] as Vector3,
      ...airPath(observerPositionM, eyeM, airScaleM(column), altitudeOver(world, eyeM) - heightM),
    } : undefined;
    const thinness = column ? Math.exp(-Math.max(0, heightM) / airScaleM(column)) : 1;
    const beams: SunBeam[] = [], skyNmgy: Vector3 = [0, 0, 0];
    for (const lamp of sky.value.lamps) {
      const query = { observerPositionM, observerNormal: normal, observerBodyRadiusM: radiusM,
        sourceId: lamp.id, sourcePositionM: lamp.positionM, sourceRadiusM: lamp.radiusM, occluders: sky.value.occluders, moment };
      const seen = defaultContactOcclusion.visibility(query);
      const dusk = air && duskOf(bands, lamp, air);
      if (dusk && !dusk.ok) return dusk;
      const clear = !dusk || seen.visibleShare === 1 ? seen.visibleShare
        : defaultContactOcclusion.visibility({ ...query, observerNormal: undefined, observerBodyRadiusM: undefined }).visibleShare;
      const edge = seen.visibleShare && horizonSine?.(unit(sub(lamp.positionM, observerPositionM)));
      const local = edge ? defaultContactOcclusion.visibility({ ...query, horizonSine: edge }) : seen;
      const sun: Vector3 = [...local.effectiveDirection], directNmgy: Vector3 = [0, 0, 0];
      const zenithCosine = dot(normal, sun);
      // source: inverse square dilution from the body centre to the ground sample.
      const relative = (len(lamp.positionM) / len(sub(lamp.positionM, observerPositionM))) ** 2;
      const share = dusk?.value(zenithCosine);
      for (const [at, { index, band, fluxNmgy, weight }] of lamp.channels.entries()) {
        const flux = relative * fluxNmgy;
        if (column) {
          const air = lightAnswer(airTakes({ ...column, zenithCosine }, band));
          if (!air.ok) return air;
          directNmgy[index]! += flux * air.value.letThrough;
          // source: shaft.wgsl shaftAt, the sky above a height is the sky of the ground as far as the beam still has light to lose there
          const { letThrough } = air.value, toGround = letThrough ** (1 / thinness);
          skyNmgy[index]! += flux * clear * share![at]! * (toGround < 1 ? (1 - letThrough) / (1 - toGround) : 0);
          if (path) {
            const vertical = lightAnswer(airTakes(column, band));
            if (!vertical.ok) return vertical;
            const { opticalDepth, spread, reflected, asymmetryG } = vertical.value;
            const { trans, scatterShare } = finiteColumn(opticalDepth, path.columns, spread + reflected);
            if (!beams.length) path.transmission[index]! += weight * trans;
            if (scatterShare > 0) {
              // source: single scattering in a slab, with the Cornette-Shanks phase function.
              const phase = phaseCs(-dot(path.toEye, sun), asymmetryG ?? 0);
              path.scatteredNmgySr[index]! += flux * seen.visibleShare * air.value.letThrough * scatterShare * phase;
            }
          }
        } else directNmgy[index]! += flux;
      }
      beams.push({ sun, directNmgy, shadow: 1 - local.visibleShare, angularRadiusRad: seen.angularHalfWidthRad });
    }
    return succeeded({ ...beams[0]!, skyNmgy, ...path && { path }, ...beams.length > 1 && { others: beams.slice(1) } });
  };
  return { incident, sunAt, daylight, airLights };
}
