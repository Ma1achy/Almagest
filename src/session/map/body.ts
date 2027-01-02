import { failed, succeeded } from '../../core/result';
import { unit, dot, sub, len } from '../../core/math/vec';
import { irradianceWm2 } from '../../core/physics/light/stellar';
import type { Vector3 } from '../../core/physics/light/sunlight';
import { canMap, groundOf } from '../../kinds/land/planet/maps/ground';
import { grouped, mapsOf, type Known, type WorldMap } from '../../kinds/land/planet/maps/record';
import '../../kinds/land/planet/maps/bodies';
import '../../kinds/land/planet/maps/waters';
import { strangeWorldMaps } from '../../kinds/land/planet/strange/maps';
import { measuredMagneticMap } from '../../kinds/land/planet/maps/magnetic';
import { DEFAULT_DEPTH_BAR, gasAt, giantRecordOf } from '../../kinds/land/planet/giants/profile';
import { interp } from '../../core/math/table';
import { wet } from '../../makers/land/planet-sites/wet';
import { geologySoon } from '../../makers/land/terrain/geology';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { places, turnOf } from '../../universe/systems/orbits/orbit';
import { luminosity, stars, type Body, type StarSystem } from '../../universe/systems/record';
import { bodyAsked } from '../deep-field/body';
import { planetOf } from '../deep-field/dated-surface';
import { sceneOrbits } from '../star-systems/placement';
import { sunParts } from '../star-systems/sun';
import { strangeRecordOf } from '../../makers/cosmos/strange/of-body';
import { discMaps, ringMaps } from './annulus';

export interface BodyMaps {
  readonly body?: Body;
  readonly name: string;
  readonly maps: readonly WorldMap[];
  readonly coast?: (direction: Vector3) => boolean;
  readonly missing: readonly AnswerFault[];
}

export async function bodyMaps(take: Take, asked: PlaceAsked, depthBar = DEFAULT_DEPTH_BAR): Promise<Answer<BodyMaps>> {
  const parts = placeParts(asked.address);
  if (!parts.ok) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a body to map' });
  }
  if (!parts.value.star || !parts.value.body) {
    const disc = await discMaps(take, asked);
    return disc.ok ? succeeded({ ...disc.value, missing: [] }) : disc;
  }
  const found = await bodyAsked(take, asked);
  if (!found.ok) return found;
  const { system, body } = found.value;
  const missing: AnswerFault[] = [];
  if (body.kind === 'star') {
    const part = sunParts(system, [body], sceneOrbits(system, asked.moment))[0];
    if (part?.hole) {
      const disc = await discMaps(take, asked);
      return disc.ok ? succeeded({ body, ...disc.value, missing }) : disc;
    }
    const known: Known = { radiusM: body.radius, ...part?.star && { star: { look: part.star, kelvin: part.temperatureK, time: asked.moment } } };
    const maps = mapsOf(known);
    const environment = await take('magnetism');
    const read = environment.ok ? await environment.value.of(asked) : environment;
    if (!read.ok) missing.push(read.error);
    else if (read.value.kind === 'star') {
      const { inside, field } = read.value;
      if (inside.bodyClass !== 'black-hole' && !maps.some(map => map.id === 'star-warmth')) {
        maps.push(amount('star-warmth', 'Temperature', 'Body', 'K', inside.surfaceWarmthK, () => inside.surfaceWarmthK));
      }
      const magnetic = measuredMagneticMap('star-magnetic', field);
      if (magnetic) maps.push(magnetic);
    }
    return succeeded({ body, name: body.name, maps: grouped(maps), missing });
  }

  const giant = body.make === 'giant' || body.make === 'neptune' ? planetOf(system, body, asked.moment) : undefined;
  const suns = lightAt(system, body, asked.moment);
  let rings: readonly WorldMap[] = [];
  if (body.ring) {
    const births = await take('births');
    const { galaxy, star } = parts.value;
    const read = births.ok ? await births.value.of({ ...asked, address: placeKey({ galaxy, star }) }) : births;
    if (!read.ok) missing.push(read.error);
    else {
      const origin = read.value.rings.find(record => record.hostBodyId === body.id);
      if (origin) rings = ringMaps(body.ring, body.radius, origin);
      else missing.push({ kind: 'part-not-in-yet', what: 'the dated ring record' });
    }
  }
  if (giant) {
    const planet = giant;
    const profile = giantRecordOf(planet);
    const sample = (d: Vector3) => gasAt(planet, d, depthBar);
    const bands = (d: Vector3) => sample(d).windEastMS;
    const most = Math.max(1, ...profile.jetWinds.map(Math.abs));
    const maps = [...mapsOf({ radiusM: body.radius, planet, suns }), ...rings];
    maps.push({ id: 'bands', name: 'Wind to the east', group: 'Air', unit: 'm/s', scale: { of: 'signed', most }, fastest: most, read: bands, way: d => [bands(d), 0] });
    maps.push(amount('gas-cloud', 'Cloud', 'Air', '%', 100, d => 100 * sample(d).bands));
    maps.push(amount('stain', 'Stain in the cloud', 'Air', '%', 100, d => 100 * interp(Math.asin(d[2]) * 180 / Math.PI, profile.bandLats, profile.bandDyes)));
    maps.push(amount('cloud-deck', 'Cloud deck', 'Air', 'bar', 50, d => sample(d).deckBar));
    return succeeded({ body, name: body.name, maps: grouped(maps), missing });
  }

  const crustFace = await take('crust');
  const crust = crustFace.ok ? await crustFace.value.of(asked) : crustFace;
  if (!crust.ok) missing.push(crust.error);
  const land = crust.ok ? crust.value.surface?.land : undefined;
  const known: Known = { radiusM: body.radius, land, planet: land?.planet, suns, crust: crust.ok ? crust.value.grid : undefined };
  if (land?.planet?.tectonics || known.crust?.ages.causes) {
    const ready = await geologySoon();
    if (!ready.ok) return failed({ kind: 'not-loaded', face: 'geology', why: ready.error.message });
  }
  if (land && canMap(land)) Object.assign(known, groundOf(land, body.radius));
  else if (land) missing.push({ kind: 'part-not-in-yet', what: 'the full ground map for this surface job' });
  const maps = grouped([...mapsOf(known), ...rings]);
  const dated = crust.ok ? crust.value.surface?.past?.now : undefined;
  if (dated?.iceShellM) maps.push(amount('ice-shell', 'Ice shell thickness', 'Below', 'm', dated.iceShellM, () => dated.iceShellM));
  if (dated) maps.push({ id: 'shield', name: 'Magnetic shield', group: 'Body', unit: '',
    scale: { of: 'kinds', names: [dated.shield] }, read: () => 0 });
  const height = maps.find(map => map.id === 'height');
  if (land && !land.small) maps.push(...strangeWorldMaps(strangeRecordOf(system, body, land.seed), height && (d => height.read(d))));
  const coast = known.planet && wet(known.planet) && height ? (d: Vector3) => height.read(d) < 0 : undefined;
  return succeeded({ body, name: body.name, maps: grouped(maps), coast, missing });
}

function amount(id: string, name: string, group: WorldMap['group'], unit: string, high: number, read: WorldMap['read']): WorldMap {
  return { id, name, group, unit, scale: { of: 'amount', low: 0, high }, read };
}

function lightAt(system: StarSystem, body: Body, moment: PlaceAsked['moment']): Known['suns'] {
  const where = places(system, moment), center = where.get(body.id);
  if (!center) return;
  const axes = turnOf(system, body, moment);
  const now = stars(system).flatMap(star => {
    const source = where.get(star.id);
    if (!source || !(star.temperature > 0)) return [];
    const offset = sub(source, center), distanceM = len(offset);
    if (!(distanceM > 0)) return [];
    const way = unit(offset, distanceM);
    const to: Vector3 = [dot(axes[0], way), dot(axes[1], way), dot(axes[2], way)];
    return [{ to, flux: irradianceWm2(luminosity(star), distanceM) }];
  });
  return { now, tilt: body.tilt, noonS: body.locked ? undefined : Math.abs(body.day) };
}
