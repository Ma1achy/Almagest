import { cos, log, sin } from '../../../core/math/det';
import { dot, len, scale, TAU } from '../../../core/math/vec';
import { gasScaleM } from '../../../core/physics/matter/gas-scale';
import { stuffById } from '../../../core/physics/matter/substances/face';
import { draw } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { gravity, type Body } from '../../../universe/systems/record';
import { surfaceGas } from '../../../universe/systems/air/surface';
import type { Colony, HabitatBase, Surroundings } from './design';
import { missing, refuse, waveHeightM } from './support';

export async function onWorld(take: Take, asked: PlaceAsked, body: Body, base: HabitatBase, colony: Colony): Promise<Answer<Surroundings>> {
  const { carrier, deck, site } = base;
  const radiusM = body.radius, gravityMS2 = gravity(body);
  const climates = await take('climate');
  if (!climates.ok) return climates;
  const climate = await climates.value.of(asked);
  if (!climate.ok) return climate;
  const { sky } = climate.value;
  const mobile = carrier.kind === 'leg' || carrier.kind === 'wheel';
  const azimuth = TAU * (mobile ? 0.75 - sky.noonTurn0 : draw(colony.seed, 'enclosure.longitude'));
  const spot = { direction: [cos(azimuth), sin(azimuth), 0] as [number, number, number], cellM: Math.max(deck.widthM, deck.lengthM) };
  const air = climate.value.at(spot);
  if (!air.ok) return air;
  const { sunlightWm2: lightWm2, kelvin } = air.value;
  const sphere = { radiusM, gravityMS2, direction: spot.direction };
  if (site === 'sky') {
    const weather = await take('weather');
    if (!weather.ok) return weather;
    const column = await weather.value.of(asked);
    if (!column.ok) return column;
    // source: isothermal hypsometric estimate of the pressure-matched flight level. Weather measures the actual gas there.
    const heightM = Math.max(deck.heightM, gasScaleM(surfaceGas(body), gravityMS2) * log(Math.max(1, body.air / colony.airPa)));
    const sample = column.value.at({ ...spot, heightM }, 'sustained');
    if (!sample.ok) return sample;
    if (!('densityKgM3' in sample.value) || typeof sample.value.densityKgM3 !== 'number')
      return missing('the measured density of this weather column');
    const { pressurePa, temperatureK, wind, densityKgM3 } = sample.value;
    return succeeded({ ...sphere, pressurePa, temperatureK, heightM, velocityMS: wind.meanMS,
      lightWm2, heatWm2: 0, gasDensityKgM3: densityKgM3 });
  }
  if (site === 'sea') {
    const waters = await take('waters');
    if (!waters.ok) return waters;
    const water = await waters.value.of(asked);
    if (!water.ok) return water;
    const surface = water.value.at(spot);
    if (!surface.ok) return surface;
    const { surfacePresent, depthM, iceThicknessM: iceM, wave, surfaceLevelM, flowVectorBodyMS } = surface.value;
    if (!surfacePresent) return failed({ kind: 'nothing-there', address: asked.address, what: 'a sea at the launch point' });
    const bottomM = carrier.kind === 'float' ? 0 : carrier.kind === 'ice' ? iceM + deck.heightM : depthM;
    const sampled = bottomM ? water.value.at({ ...spot, heightM: -bottomM }) : surface;
    if (!sampled.ok) return sampled;
    const { column } = sampled.value;
    let heatWm2 = 0;
    if (base.source === 'vent') {
      const crust = await take('crust');
      if (!crust.ok) return crust;
      const crustHere = await crust.value.of(asked);
      if (!crustHere.ok) return crustHere;
      const heat = crustHere.value.at(spot);
      if (!heat.ok) return heat;
      heatWm2 = heat.value.heatWm2;
    }
    return succeeded({ ...sphere, pressurePa: bottomM ? column.pressurePa : body.air, temperatureK: column.warmthK,
      velocityMS: flowVectorBodyMS, heightM: surfaceLevelM - bottomM, lightWm2: bottomM ? column.optics.totalVisibleWm2 : lightWm2, heatWm2,
      sea: { depthM, bottomM, iceM, densityKgM3: column.densityKgM3, nearVent: column.vent.active,
        waveM: waveHeightM(wave) } });
  }
  if (air.value.isSea) return refuse('bearing', 'Choose exposed ground for this foundation.');
  const crust = await take('crust');
  if (!crust.ok) return crust;
  const local = await crust.value.of(asked);
  if (!local.ok) return local;
  const support = local.value.at(spot);
  if (!support.ok) return support;
  const contacts = await take('contact');
  if (!contacts.ok) return contacts;
  const contact = await contacts.value.of(asked);
  if (!contact.ok) return contact;
  const { elevationM } = climate.value.forcing.sampleAt(spot.direction, asked.moment);
  const startM = scale(spot.direction, radiusM + elevationM + deck.heightM);
  const touch = contact.value.sweep(startM, scale(spot.direction, -2 * deck.heightM), 0);
  if (!touch.ok) return touch;
  if (!touch.value) return missing('contact below the foundation');
  const { normal, stuffId, atM } = touch.value;
  const substance = stuffById(stuffId);
  if (!substance.ok) return missing('foundation material ' + substance.error.id);
  const { structure, strength, bed } = substance.value;
  if (structure.looseHeap && !bed.bearingPa.known) return missing('bearing pressure of loose ' + stuffId);
  const bearingPa = bed.bearingPa.known ? bed.bearingPa.value : strength.pushPa.value;
  const vertical = dot(normal, spot.direction);
  if (vertical <= 0) return refuse('bearing', 'Choose a surface that faces out of the ground.');
  const gradeTan = Math.sqrt(Math.max(0, 1 - vertical ** 2)) / vertical;
  // source: equatorial eastward speed of sunrise relative to a rotating surface, circular orbit.
  const dawnMS = TAU * radiusM * (1 / sky.yearS - sky.spinWay / sky.spinS);
  const heightM = len(atM) - radiusM - (base.roof ? base.roof.thicknessM + deck.heightM : 0);
  // source: workshop specification, driven pads require a coefficient of traction of 0.5.
  return succeeded({ ...sphere, heightM, temperatureK: kelvin, lightWm2, heatWm2: support.value.heatWm2,
    velocityMS: support.value.driftMS, pressurePa: body.air, dawnMS,
    ground: { bearingPa, gradeTan, traction: 0.5, rail: false } });
}
