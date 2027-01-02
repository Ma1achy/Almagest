import { failed, succeeded, type Result } from '../../core/result';
import { isPlace, type StarPlace } from './star-place';

export interface TileAt { readonly face: number; readonly level: number; readonly i: number; readonly j: number }
export interface PlaceParts {
  readonly galaxy: string;
  readonly star?: StarPlace;
  readonly body?: string;
  readonly ground?: TileAt;
  readonly thing?: string;
}
export type PlaceKeyFault = { readonly kind: 'not-a-place'; readonly key: string };

export type PlaceKey = string;
export const WITHIN = '>', WHOLE_UNIVERSE = '';
const GROUND = 'ground ', THING = 'thing ';
export const starPart = (star: StarPlace) => star.join('/');
export const groundPart = ({ face, level, i, j }: TileAt) => `${GROUND}${face}/${level}/${i}/${j}`;
export const thingPart = (thing: string) => THING + thing;

export function placeKey({ galaxy, star, body, ground, thing }: PlaceParts): PlaceKey {
  return [galaxy, ...star ? [starPart(star)] : [], ...body ? [body] : [], ...ground ? [groundPart(ground)] : [], ...thing ? [thingPart(thing)] : []].join(WITHIN);
}

export function placeParts(key: string): Result<PlaceParts, PlaceKeyFault> {
  const [galaxy, starText, body, ...rest] = key.split(WITHIN), refused = failed({ kind: 'not-a-place', key } as const);
  if (!galaxy) return refused;
  if (starText === undefined) return succeeded({ galaxy });
  const words = starText.split('/');
  if (words.some(word => !/^-?\d+$/.test(word))) return refused;
  const star = words.map(Number);
  if (!isPlace(star)) return refused;
  if (body === undefined) return succeeded({ galaxy, star });
  if (!body || body.startsWith(GROUND) || body.startsWith(THING)) return refused;
  let ground: TileAt | undefined, thing: string | undefined;
  for (const part of rest) {
    if (part.startsWith(THING) && part.length > THING.length && !thing) thing = part.slice(THING.length);
    else if (part.startsWith(GROUND) && !ground && !thing) {
      const words = part.slice(GROUND.length).split('/');
      if (words.some(word => !/^-?\d+$/.test(word))) return refused;
      const [face, level, i, j, more] = words.map(Number);
      if (more !== undefined || ![face, level, i, j].every(Number.isSafeInteger)) return refused;
      ground = { face: face!, level: level!, i: i!, j: j! };
    } else return refused;
  }
  return succeeded({ galaxy, star, body, ...ground && { ground }, ...thing && { thing } });
}

let lastBody: { readonly within: string; readonly key: string } | undefined;
// source: OURS, the last body is remembered, for a picture asks this of hundreds of pages and things of one world
export function bodyKeyOf(key: string): PlaceKey | undefined {
  if (lastBody && (key === lastBody.key || key.startsWith(lastBody.within))) return lastBody.key;
  const parts = placeParts(key);
  if (!parts.ok || !parts.value.body) return;
  const { galaxy, star, body } = parts.value, own = placeKey({ galaxy, star, body });
  lastBody = { within: own + WITHIN, key: own };
  return own;
}

export function starKeyOf(key: string): PlaceKey | undefined {
  const parts = placeParts(key);
  if (!parts.ok || !parts.value.star) return;
  return placeKey({ galaxy: parts.value.galaxy, star: parts.value.star });
}

export const holds = (outer: string, inner: string) => inner === outer || inner.startsWith(outer + WITHIN);
export const touches = (moved: readonly string[], asked: string) => moved.some(place => holds(place, asked) || holds(asked, place));
