export const MEDIA = ['land', 'water', 'climb', 'air', 'burrow'] as const;
export type Medium = typeof MEDIA[number];
export type Shares = Readonly<Record<Medium, number>>;
export type Realm = 'dry' | 'wet';
export const REALMS: readonly Realm[] = ['dry', 'wet'];
export const realmOf = (medium: Medium): Realm => medium === 'water' ? 'wet' : 'dry';

export interface MediaUse { readonly feeds: Shares; readonly rests: Shares; readonly breeds: Shares; readonly young: Shares }
export interface Breath { readonly lungs: boolean; readonly gills: boolean; readonly skin: boolean; readonly holdS: number }

export function shares(part: Partial<Record<Medium, number>>): Shares {
  const sum = MEDIA.reduce((a, m) => a + Math.max(0, part[m] ?? 0), 0);
  const of = (m: Medium) => sum > 0 ? Math.max(0, part[m] ?? 0) / sum : 0;
  return { land: of('land'), water: of('water'), climb: of('climb'), air: of('air'), burrow: of('burrow') };
}

export const alike = (part: Partial<Record<Medium, number>>): MediaUse => {
  const all = shares(part);
  return { feeds: all, rests: all, breeds: all, young: all };
};

export const livesIn = ({ feeds, rests, breeds, young }: MediaUse, medium: Medium): number =>
  0.5 * feeds[medium] + 0.3 * rests[medium] + 0.1 * breeds[medium] + 0.1 * young[medium];
export const uses = (use: MediaUse, medium: Medium): boolean => livesIn(use, medium) > 0;
export const usedMedia = (use: MediaUse): Medium[] => MEDIA.filter(m => uses(use, m));
export const inRealm = (part: Shares, realm: Realm): number => realm === 'wet' ? part.water : 1 - part.water;

// source: PRIOR, a body made for one medium moves and feeds in it at its best, one shared among n alike at 1 / sqrt(n) (a wing that swims costs an auk about twice the flight of its like, Elliott and others 2013)
export const skillOf = (use: MediaUse): number => Math.sqrt(MEDIA.reduce((a, m) => a + livesIn(use, m) ** 2, 0));

// source: Halsey, Butler and Blackburn 2006, dives of breath holders last longer with mass, about to the power 0.4 (their factor from memory)
export const holdS = (massKg: number): number => 90 * massKg ** 0.37;

export function breathOf(use: MediaUse, massKg: number): Breath {
  const water = livesIn(use, 'water'), wetYoung = use.young.water > 0.5 && water < 0.95;
  const gills = water > 0.95 || wetYoung, lungs = water <= 0.95;
  return { lungs, gills, skin: wetYoung && massKg < 1, holdS: lungs ? holdS(massKg) : 0 };
}
