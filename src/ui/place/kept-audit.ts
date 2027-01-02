import { HOME } from '../../universe/address/home';
import { placeKey } from '../../universe/address/place-key';
import { KEPT } from '../../universe/systems/kept';
import { PLACES, type Place } from './index';

export type KeptPlaceStatus = 'fits' | 'laid' | 'needs-maker';

export interface KeptPlaceRecord {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly address: string;
  readonly seed: number;
  readonly status: KeptPlaceStatus;
  readonly listed: boolean;
  readonly moment?: string;
  readonly ground?: NonNullable<Place['ground']>;
  readonly whyNot?: string;
}

const HOME_GALAXY = `${HOME.level}/${HOME.cell[0]}/${HOME.cell[1]}/${HOME.cell[2]}/${HOME.path[0]}`;

function keptKeyOf(place: Place): string {
  const s = place.system;
  return JSON.stringify([s.seed, s.mass, s.age, s.metals, s.stars ?? 1, s.light ?? null]);
}

function classify(place: Place): { readonly status: KeptPlaceStatus; readonly whyNot?: string } {
  if (place.ground) return { status: 'fits' };
  if (KEPT[keptKeyOf(place)]) return { status: 'laid' };
  if (place.system.bent) return { status: 'needs-maker', whyNot: 'gravitational lens geometry awaits lens face wiring' };
  if (place.system.birth) return { status: 'laid' };
  if (place.system.compact) return { status: 'laid' };
  if (place.system.disc) return { status: 'laid' };
  return { status: 'needs-maker', whyNot: 'custom star record not frozen in kept.json' };
}

export function auditKeptPlaces(places: readonly Place[] = PLACES): readonly KeptPlaceRecord[] {
  return places.map((place, index): KeptPlaceRecord => {
    const { status, whyNot } = classify(place);
    const address = placeKey({
      galaxy: HOME_GALAXY,
      star: [0, 3, 0, 0, 100 + index],
      ...place.ground ? { body: place.ground.world } : {},
    });
    return {
      id: place.id,
      name: place.name,
      kind: place.kind,
      address,
      seed: place.system.seed,
      status,
      listed: !place.unlisted,
      ...place.ground ? { moment: place.ground.moment, ground: place.ground } : {},
      ...whyNot ? { whyNot } : {},
    };
  });
}

export function keptPlaceCounts(records: readonly KeptPlaceRecord[] = auditKeptPlaces()): Readonly<Record<KeptPlaceStatus, number>> {
  const counts = { fits: 0, laid: 0, 'needs-maker': 0 };
  for (const record of records) counts[record.status]++;
  return counts;
}
