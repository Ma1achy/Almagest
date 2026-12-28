import { failed, succeeded, type Result } from '../../../core/result';
import { wayAtMoment } from '../../../makers/built/ways/closed-form';
import { cellTraversalSummary } from '../../../makers/built/ways/routes/cost';
import { directionFromLatLon, greatCircleDistanceM, latLonFromDirection, WAY_LAYERS, type WayGroundSource, type WayLayer, type WorldWayPoint } from '../../../makers/built/ways/ground-sample';
import { WAY_BASE_LIST, type WayBodyRecord } from '../../../makers/built/ways/record';
import { findWay, type FoundWay, type NoWay } from '../../../makers/built/ways/routes/search';
import { seconds, type Moment } from '../../../universe/time/clock';

export interface WayAsked { readonly action: string; readonly words: readonly string[]; readonly now: Moment; readonly at?: Moment; readonly layer: string; readonly heightM: number }
export interface WayPlace { readonly source?: WayGroundSource; grown?(recipe: string): Result<WayBodyRecord, { readonly kind: 'bad-recipe'; readonly why: string }> }
export type WayFault = NoWay
  | { readonly kind: 'no-such-body'; readonly name: string; readonly has: readonly string[] }
  | { readonly kind: 'bad-recipe'; readonly why: string }
  | { readonly kind: 'no-such-layer'; readonly name: string; readonly has: readonly WayLayer[] }
  | { readonly kind: 'needs-place'; readonly needs: 'a world with ground' }
  | { readonly kind: 'needs-numbers'; readonly words: string }
  | { readonly kind: 'no-such-action'; readonly action: string; readonly has: readonly string[] };

export const WAY_ACTIONS = ['bases', 'why', 'find', 'at'] as const;
const DEGREE = Math.PI / 180, FINEST_M = 2, CELLS_OF_A_WAY = 256;

function bodyNamed(name: string, place: WayPlace): Result<WayBodyRecord, WayFault> {
  if (name.startsWith('{') && place.grown) return place.grown(name);
  const base = WAY_BASE_LIST.find(b => b.id === name);
  return base ? succeeded(base) : failed({ kind: 'no-such-body', name, has: WAY_BASE_LIST.map(b => b.id) });
}
const numbersOf = (words: readonly string[], count: number, says: string): Result<number[], WayFault> => {
  const all = words.slice(0, count).map(Number);
  return all.length === count && all.every(Number.isFinite) ? succeeded(all) : failed({ kind: 'needs-numbers', words: says });
};
const isLayer = (name: string): name is WayLayer => WAY_LAYERS.some(l => l === name);
const layerOf = (name: string): Result<WayLayer, WayFault> => isLayer(name) ? succeeded(name) : failed({ kind: 'no-such-layer', name, has: WAY_LAYERS });

function modesOf({ knots }: FoundWay): Record<string, { legs: number; distanceM: number; costS: number }> {
  const out: Record<string, { legs: number; distanceM: number; costS: number }> = {};
  knots.slice(1).forEach((knot, i) => {
    const row = out[knot.mode] ??= { legs: 0, distanceM: 0, costS: 0 }, before = knots[i]!;
    row.legs++;
    row.distanceM += knot.cumulativeDistanceM - before.cumulativeDistanceM;
    row.costS += knot.cumulativeCostS - before.cumulativeCostS;
  });
  return out;
}
const movesOf = ({ parts: { land, water, climb, air, burrow, space } }: WayBodyRecord) => ({ land: land.enabled, wade: water.canWade, swim: water.canSwim, climb: climb.enabled, fly: air.enabled, burrow: burrow.enabled, space: space.enabled });

function onGround(ask: WayAsked, place: WayPlace): Result<object, WayFault> {
  const { source } = place, body = bodyNamed(ask.words[0] ?? 'walker', place), layer = layerOf(ask.layer), offsetFromSurfaceM = ask.heightM;
  if (!source) return failed({ kind: 'needs-place', needs: 'a world with ground' });
  if (!body.ok) return body;
  if (!layer.ok) return layer;
  const who = body.value, pointAt = (lat = 0, lon = 0): WorldWayPoint => ({ domain: 'world', worldAddress: source.worldAddress, radiusM: source.radiusM, dir: directionFromLatLon(lat * DEGREE, lon * DEGREE), layer: layer.value, offsetFromSurfaceM });
  if (ask.action === 'why') {
    const spot = numbersOf(ask.words.slice(1), 2, 'BODY LATITUDE LONGITUDE');
    if (!spot.ok) return spot;
    const ground = source.sample(pointAt(...spot.value).dir, FINEST_M, ask.at ?? ask.now);
    return succeeded({ who: who.id, worldAddress: source.worldAddress, layer: layer.value, ...cellTraversalSummary(who, ground, layer.value, offsetFromSurfaceM), ground });
  }
  const ends = numbersOf(ask.words.slice(1), 4, 'BODY FROM_LATITUDE FROM_LONGITUDE TO_LATITUDE TO_LONGITUDE');
  if (!ends.ok) return ends;
  const from = pointAt(ends.value[0], ends.value[1]), to = pointAt(ends.value[2], ends.value[3]);
  const found = findWay(who, from, to, ask.now, source, { targetResolutionM: Math.max(FINEST_M, greatCircleDistanceM(from.dir, to.dir, source.radiusM) / CELLS_OF_A_WAY) });
  if (!found.ok) return found;
  const { knots, coarseKnots: _, departMoment, arriveMoment, ...way } = found.value;
  if (ask.action === 'find') return succeeded({ ...way, departMoment: String(departMoment), arriveMoment: String(arriveMoment), knots: knots.length, modes: modesOf(found.value), why: knots.at(-1)?.why });
  const when = ask.at ?? ask.now, state = wayAtMoment(found.value, when, undefined, { who, source }), { latRad, lonRad } = latLonFromDirection(state.dir);
  return succeeded({ who: who.id, secondsSinceDepart: seconds(when - departMoment), latitude: latRad / DEGREE, longitude: lonRad / DEGREE, ...state });
}

export function inspectWays(ask: WayAsked, place: WayPlace): Result<object, WayFault> {
  if (ask.action === 'bases') return succeeded({ bases: WAY_BASE_LIST.map(b => ({ id: b.id, name: b.name, moves: movesOf(b) })) });
  if (ask.action === 'why' || ask.action === 'find' || ask.action === 'at') return onGround(ask, place);
  return failed({ kind: 'no-such-action', action: ask.action, has: WAY_ACTIONS });
}
