import { addressed } from '../names';
import { atPlace } from '../engine/run/fields/addressed';
import { work } from '../engine/run/jobs/index';
import { BoundedMap } from '../core/memory/cache';
import { seedOf } from '../core/random/universe';
import { heard } from '../core/workers/spawn';
import { referenceAt, starNote } from '../search/distance/notes';
import { placeKey, placeParts, type PlaceKey, type PlaceParts } from '../universe/address/place-key';
import { HOME_SYSTEM_KEY, realSkyOver } from '../universe/address/home';
import { commonIn } from '../universe/common';
import type { Body } from '../universe/systems/record';
import { landingView } from './flight/landing-view';
import { flightOptions } from './flight/options';
import type { BareSession } from './index';
import type { Plug } from './plug/contract';
import type { LandingWish } from './things/landing';

const expecting: Plug = { id: 'expected-places', name: 'Places expected', ticket: 'first-load',
  reads: ['world-land', 'ages', 'facts', 'things', 'peoples', 'buildings', 'town-works', 'weather', 'small-bodies'] };
// source: OURS, more than a page of results is no expectation any more
const MOST = 16;

// source: ESTIMATE, seconds from where a person is now to the press that takes them there, and how much later each next one of a list is
const SOON_S = { over: { first: 1, each: 0 }, typed: { first: 2, each: 1 }, chosen: { first: 3, each: 0 }, found: { first: 5, each: 1 }, view: { first: 30, each: 5 }, known: { first: 60, each: 10 } } as const;
// source: OURS, so many worlds of the record are made ahead for whoever stands elsewhere: some 22 MB for the Earth, its charter of 6.6, its climate of 2.4 and its globe of 12 (measured in Node on 2 January 2027), and under 2 MB for one without plates. The memory of the jobs gives all guesses together a quarter of its room
const MOST_KNOWN = 4;
export type Expecting = keyof typeof SOON_S;
export interface ExpectedPlace { readonly address: string; readonly flags?: Readonly<Record<string, string>> }

// source: OURS, an address stands whole in what is typed, behind the name of a command or before its flags
export function placesIn(text: string): ExpectedPlace[] {
  const words = text.trim().split(/\s+/), from = words.findIndex(word => word.startsWith('--')), own = from < 0 ? words : words.slice(0, from);
  const flags = Object.fromEntries(words.slice(own.length).flatMap(word => { const [name, value] = word.slice(2).split('='); return word.startsWith('--') && name && value ? [[name, value]] : []; }));
  return [own.join(' '), own.slice(1).join(' '), ...own].flatMap(part => { const read = part ? addressed(part) : undefined; return read?.ok ? [{ address: read.value, flags }] : []; });
}

const keyOf = ({ address, flags }: ExpectedPlace) => JSON.stringify([address, flags ?? {}]);

type Visit = Pick<BareSession, 'faces' | 'clock' | 'obs' | 'camera' | 'expectLandings'>;
interface Row { readonly key: string; readonly of: Pick<PlaceParts, 'galaxy' | 'star'>; readonly star: PlaceKey; readonly place: ExpectedPlace; readonly inS: number }
interface WorldRow extends Row { readonly world: PlaceKey }

// source: OURS, whoever chooses a star goes on to one of its worlds, and the wide ones are seen first
export const worldsToExpect = (bodies: readonly Pick<Body, 'id' | 'kind' | 'make' | 'radius'>[]): readonly string[] =>
  bodies.filter(({ kind, make }) => kind !== 'star' && make !== 'giant' && make !== 'neptune').sort((a, b) => b.radius - a.radius).map(({ id }) => id);

// source: OURS, the world with seas first, then what goes round it, then the wide ones
export function worldsKnown(bodies: readonly Pick<Body, 'id' | 'kind' | 'make' | 'radius' | 'about'>[]): readonly string[] {
  const home = bodies.find(({ make }) => make === 'sea')?.id, near = ({ id, about }: Pick<Body, 'id' | 'about'>) => id === home ? 0 : about === home ? 1 : 2, by = new Map(bodies.map(body => [body.id, near(body)]));
  return [...worldsToExpect(bodies)].sort((a, b) => by.get(a)! - by.get(b)!).slice(0, MOST_KNOWN);
}

// source: OURS, whatever an arrival needs of a place that somebody is likely to choose is asked of the makers that an arrival asks, in the same order, and behind all that is wanted now
export class ExpectedPlaces {
  private readonly lists = new Map<Expecting, readonly (Row | WorldRow)[]>();
  private readonly opened = new BoundedMap<PlaceKey, readonly string[]>(MOST * Object.keys(SOON_S).length);
  private readonly known = new BoundedMap<string, LandingWish | 'no ground'>(MOST);
  private making = false;
  constructor(private readonly visit: Visit) {}

  expect(from: Expecting, places: readonly ExpectedPlace[]) {
    const { first, each } = SOON_S[from];
    this.lists.set(from, places.slice(0, MOST).flatMap((place, n) => {
      const parts = placeParts(place.address);
      if (!parts.ok || !parts.value.star) return [];
      const { galaxy, star, body } = parts.value;
      return [{ key: keyOf(place), ...body && { world: placeKey({ galaxy, star, body }) }, of: { galaxy, star }, star: placeKey({ galaxy, star }), place, inS: first + n * each }];
    }));
    this.tell();
    if (!this.making) heard(this.make(), 'Making expected places ahead');
  }

  async expectKnown() {
    const universe = { seed: seedOf(this.visit.obs), how: commonIn(this.visit.obs) };
    if (!realSkyOver(universe)) return;
    const { laidSystem } = await import('../universe/systems/laid');
    this.expect('known', worldsKnown(laidSystem('sol').bodies).map(id => ({ address: HOME_SYSTEM_KEY + '>' + id })));
  }

  private worldsOf(row: Row | WorldRow): readonly (Row | WorldRow)[] {
    const opened = 'world' in row ? undefined : this.opened.get(row.star);
    return opened?.map((body, n) => {
      const world = placeKey({ ...row.of, body }), place = { ...row.place, address: world };
      return { ...row, key: keyOf(place), world, place, inS: row.inS + (n + 1) * SOON_S.view.each };
    }) ?? [row];
  }
  private get rows() {
    const nearest = new Map<string, Row | WorldRow>();
    for (const row of [...this.lists.values()].flat().flatMap(row => this.worldsOf(row)).sort((a, b) => a.inS - b.inS)) if (!nearest.has(row.key)) nearest.set(row.key, row);
    return [...nearest.values()].slice(0, MOST);
  }

  private told = '';
  private tell() {
    const ready = this.rows.flatMap(({ key }) => { const wish = this.known.get(key); return wish && wish !== 'no ground' ? [{ key, wish }] : []; }), told = ready.map(({ key }) => key).join();
    if (told === this.told) return;
    this.told = told;
    this.visit.expectLandings(ready.map(({ wish }) => wish));
  }

  private async make() {
    this.making = true;
    try {
      for (let row = this.next(); row; row = this.next()) {
        const undo = work().expect('world' in row ? row.world : row.star);
        try {
          if ('world' in row) this.known.set(row.key, await this.wishFor(row) ?? 'no ground');
          else this.opened.set(row.star, await this.open(row));
        } finally { undo(); }
        this.tell();
      }
    } finally { this.making = false; }
  }
  private next() { return this.rows.find(({ key }) => !this.known.get(key)); }

  private asked({ flags }: ExpectedPlace) {
    const options = flightOptions(flags ?? {});
    return { options, moment: options.ok && options.value.moment !== undefined ? options.value.moment : this.visit.clock.now };
  }
  private async open({ place, star }: Row) {
    const { take } = await this.visit.faces(), ages = await atPlace(take(expecting), 'ages', { address: star, moment: this.asked(place).moment });
    return ages.ok && ages.value.system ? worldsToExpect(ages.value.system.system.bodies) : [];
  }

  private async wishFor({ place, world, star }: WorldRow): Promise<LandingWish | undefined> {
    const { obs, camera } = this.visit, { options, moment } = this.asked(place);
    const { take } = await this.visit.faces(), faces = take(expecting), universe = { seed: seedOf(obs), how: commonIn(obs) };
    const { flightTarget } = await import('./flight/address');
    const target = await flightTarget(faces, universe, { address: place.address, moment }, options.ok ? options.value.spot : undefined), land = await atPlace(faces, 'world-land', { address: world, moment });
    const surface = land.ok ? land.value.recipe : undefined, parts = placeParts(star);
    if (!surface || surface.land.planet?.giant || surface.land.small || !parts.ok) return;
    const site = target.ok && target.value.kind === 'system' && target.value.site && 'exact' in target.value.site ? target.value.site : undefined;
    return { frame: world + '/ground', radiusM: surface.radiusM, land: surface.land, asked: { address: world, moment },
      star: starNote({ ...universe, address: star, moment: referenceAt(parts.value.star!, moment) }),
      ...site && options.ok && { view: landingView(site.spot.direction, surface.radiusM, site.sizeM, options.value, camera) } };
  }
}
