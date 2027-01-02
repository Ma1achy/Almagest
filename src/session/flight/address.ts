import { waited } from '../../core/tape/waits';
import { failed, succeeded } from '../../core/result';
import type { Vector3 } from '../../core/math/vec';
import { atPlace } from '../../engine/run/fields/addressed';
import { addressed } from '../../names';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { Answer, PlaceAsked, Spot, Take, UniverseAsked } from '../../universe/address/faces';
import { catalogueAddress } from '../../universe/catalogue/address';
import { laidPlace } from '../../universe/systems/laid';
import { bodyOf, stars } from '../../universe/systems/record';
import { isDrifterCell } from '../../universe/births/drifters';
import { outward } from '../../universe/systems/orbits/outward';
import { designSoon } from '../worlds/design/soon';
import type { Design } from '../worlds/design/scene';
import type { SavedSystem } from '../star-systems/system';
import { spacePlace, type NebulaReader, type SpacePlace } from './space-place';
import { openVisit } from '../../search/distance/galaxy';
import { addressSite, siteSoon, type AddressSite, type SiteSoon } from './site';

interface SystemTarget {
  readonly body?: string;
  readonly site?: AddressSite | SiteSoon;
  readonly piece?: { readonly centreM: Vector3; readonly radiusM: number };
}

type SystemSource = { readonly design: Design } | { readonly atPc: Vector3; readonly saved: Omit<SavedSystem, 'at'> };
export type FlightTarget = { readonly address: string; readonly galaxy: string } & (
  | { readonly kind: 'galaxy' }
  | { readonly kind: 'space' } & SpacePlace
  | { readonly kind: 'system' } & SystemTarget & SystemSource
  | { readonly kind: 'drifter'; readonly atGalaxyUnits: Vector3; readonly radiusM: number }
);

const smallThingSoon = async (asked: import('../deep-field/small/things').Asked) => (await import('../deep-field/small/things')).smallThingAt(asked);

export async function flightTarget(take: Take, universe: UniverseAsked, asked: PlaceAsked, direction?: Readonly<Spot['direction']>, nebulaOf?: NebulaReader): Promise<Answer<FlightTarget>> {
  const read = addressed(asked.address);
  if (!read.ok) return failed({ kind: 'outside-law', law: 'Catalogue number', says: read.error.say });
  const named = read.value.includes('>') ? undefined : await designSoon(read.value);
  const address = named ? named.address : laidPlace(read.value) ?? read.value, place = placeParts(address);
  const absent = (what: string): Answer<never> => failed({ kind: 'nothing-there', address, what });
  if (!place.ok) {
    const [galaxy, star, body, ...suffix] = address.split('>');
    if (!galaxy || !catalogueAddress(galaxy).ok && !await designSoon(galaxy)) return absent('catalogue galaxy ' + (galaxy || '(empty)'));
    if (!star || !placeParts(placeKey({ galaxy }) + '>' + star).ok) return absent('star address ' + (star || '(empty)'));
    if (!body) return absent('body identifier');
    return absent('address suffix ' + suffix.join('>'));
  }
  const { galaxy, star, body, ground, thing } = place.value;
  if (direction && (!body || ground || thing)) return failed({ kind: 'outside-law', law: 'Ground spot', says: 'Use --spot with a body address' });
  const design = named ?? await designSoon(galaxy);
  if (design) {
    if (!star || design.scene.of!.some((value, index) => value !== star[index])) return absent('star in this design');
    const member = body ? design.scene.spheres.find(sphere => sphere.id === body) : undefined;
    if (body && !member) return absent('body ' + body);
    const target = { kind: 'system' as const, address, galaxy, body, design };
    if (!ground && !thing && !direction) return succeeded(target);
    if (!member?.land) return absent('solid ground');
    const site = await waited('jump: the height of the site', addressSite(take, { ...asked, address }, place.value, member.radiusM, direction));
    return site.ok ? succeeded({ ...target, site: site.value }) : site;
  }
  if (!catalogueAddress(galaxy).ok) return absent(`catalogue galaxy ${galaxy}`);
  if (!star) return succeeded({ kind: 'galaxy', address, galaxy });
  if (!body && isDrifterCell(star)) {
    const found = await smallThingSoon({ ...asked, ...universe, take, address });
    if (!found.ok) return found;
    return found.value.kind === 'free world' ? succeeded({ kind: 'drifter', address, galaxy, atGalaxyUnits: found.value.atGalaxyUnits, radiusM: found.value.radiusM }) : absent('free world');
  }
  const space = await waited('jump: the place in space', spacePlace(take, { ...asked, address }, place.value, nebulaOf));
  if (!space.ok) return space;
  if (space.value) return succeeded({ kind: 'space', address, galaxy, ...space.value });
  const starAt = { ...asked, address: placeKey({ galaxy, star }) };
  const age = await waited('jump: the star at its date', atPlace(take, 'ages', starAt));
  if (!age.ok) return age;
  const { system } = age.value;
  if (!system || age.value.phase === 'gone' || age.value.phase === 'not yet' && system.formation?.stage !== 'cloud') return absent('star at this date');
  const reference = age.value.catalogue ? succeeded(age.value) : await waited('jump: the place of the star in the catalogue', atPlace(take, 'ages', { ...starAt, moment: 0n }));
  if (!reference.ok) return reference;
  const { catalogue } = reference.value;
  if (!catalogue) return absent('catalogue position for the star at this date');
  const target = { kind: 'system' as const, address, galaxy, body, atPc: catalogue.atPc,
    saved: { ...system.system.spec, in: catalogue.place, star: true } };
  if (!ground && thing && /^(?:ring )?\d+$/.test(thing)) {
    const small = await smallThingSoon({ ...asked, ...universe, take, address });
    if (!small.ok) return small;
    if (small.value.kind === 'free world') return absent(thing);
    const { posM, radiusM } = small.value;
    return succeeded({ ...target, body: bodyOf(system.system, body!)?.id, piece: { centreM: outward(system.system)(posM), radiusM } });
  }
  if (!body) return succeeded({ ...target, body: system.formation ? undefined : stars(system.system)[0]?.id });
  const member = bodyOf(system.system, body);
  if (!member) return absent(`body ${body} at this date`);
  if (!ground && !thing && !direction) return succeeded(target);
  if (!ground && thing === 'people') {
    const peoples = await atPlace(take, 'peoples', { ...asked, address: placeKey({ galaxy, star, body }) });
    return peoples.ok ? succeeded(target) : peoples;
  }
  const here = { ...asked, address };
  const site = await waited('jump: the height of the site', (async () => thing || !openVisit() ? addressSite(take, here, place.value, member.radius, direction) : siteSoon(take, universe, here, place.value, member.radius, direction))());
  return site.ok ? succeeded({ ...target, site: site.value }) : site;
}
