import { atOnce } from '../../../../../core/workers/steps';
import { gatherSteps, secondarySteps } from '../../../terrain/craters-law';
import { stoneBands } from '../../../terrain/relief/detail/cover';
// source: cloud/planet-land-2 planet-surfaces/worlds.ts, height.ts
import { exp, hypot, log2, pow, pow2, tanh, two } from '../../../../../core/math/det';
import { CELLS, direction, faceOf, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import type { TileAt } from '../../../../../universe/address/place-key';
import { tape } from '../../../../../core/tape/writer';
import { REACH, basins, exposure, gather, lostCraterSlope, stamp, type Crater, type CraterLaw, type Ground } from '../craters';
import { add, clamp, cross, dot, fbm, hash4, len, lost, mix, noise, ridges, sat, scale, shown, smooth, unit } from '../../../terrain/noise';
import type { Substance } from '../spectra';
import { climateOf, lies, weathered, type Weathered } from '../weathered';
import { makersOfPlaces } from '../../made/designed';
import { waterCode, lieOf, type PlacedLand } from '../../made/placed';
import { grows, type Lie } from '../../site-place';
import { FIRST, insideOf, type Inside } from '../inside';
import { stampPatchCraters } from '../../../terrain/craters-stamp';
import { TONGUE_M, shieldFlows, tongueForm } from '../../../terrain/landforms/fire/shield-flows';
import { impactTrace } from '../../../terrain/landforms/impact';
import { FIELDS, RELIEF_FIELDS, plateRelief } from '../../../terrain/landforms/plate-relief';
import { heightForms } from '../../../terrain/landforms/causes';
import type { HeightForm } from '../../../terrain/landforms/gives';
import type { Skin, Surface } from './skin';
import { datumBoundsM, figureRiseM, type Datum } from './datum';
import { compose } from './compose';
import type { PlacedPassage } from '../../../terrain/landforms/water/channels/passage';
import type { Edits } from './edits';
import type { Strewn } from '../../made/strewn';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { madeList, madeWorld, painted, type MadeKind, type MadeWorld } from '../../made/index';
import { madeHeightSteps } from '../../made/heights';
import type { Planet } from '../../living/record';
import type { Charter, Globe, SettledCharter } from '../../living/globe';
import { globeOf, livingPlaces, livingSheetSteps, type Living, type Forming, type LivingSheet } from '../../living/ground/relief';
import { LIVE, livingMatter } from '../../living/ground/soils';
import { boundsOf, formOf, reach as formReach, type Form, type SmallBody } from '../../../../cosmos/small-bodies/form';
import { STUFF, type Stuff } from '../../../../cosmos/small-bodies/substance';

export interface SmallLand { body: SmallBody; stuff: Stuff }

export interface Land {
  minerals?: import('./minerals').SurfaceMinerals;
  datum?: Datum;
  elapsedGyr?: number;
  craterSpanGyr?: number;
  rusty?: boolean;
  weathering?: import('../../../terrain/history/world').World;
  reliefSites?: readonly import('../../../terrain/landforms/erosion/profiles').ReliefSite[];
  skins?: readonly Skin[]; passages?: readonly PlacedPassage[]; edits?: Edits; crust?: import('../../../../../universe/elements').Inventory; seed: number; gravity: number; oldestGyr: number;   inside?: number;   close?: boolean;   planet?: Planet;   place?: PlacedLand;   made?: MadeKind;   strewn?: Strewn;   grown?: boolean;   floats?: number; small?: SmallLand }
export interface SmallWorldState { body: SmallBody; stuff: Stuff; form: Form; far: (d: Vector3) => number; fastFar: (d: Vector3) => number; topM: number; bottomM: number }
export interface World extends Omit<Land, 'made' | 'inside' | 'small'> {
  traces?: import('./traces').Traces;
  changeM?: (direction: Vector3) => number;
  inside: Inside;
  made?: MadeWorld;
  placed?: { lie: Lie; level: number };
  radiusM: number;
  law: CraterLaw;
  low: Vector3;
  basins: Crater[];
  weathered: Weathered;
  living?: Living;
  forming?: Forming;
  small?: SmallWorldState;
}
const EMPTY_INSIDE: Inside = { swells: [], shields: [], rift: null, low: FIRST.low };
const EMPTY_WEATHERED: Weathered = new Float64Array(0);
export const TOP_M = 23000, BOTTOM_M = -12000;
export function endsOf(land: Pick<Land, 'small' | 'datum'> | undefined, radiusM: number): { top: number; bottom: number } {
  if (land?.datum) {
    const { high, low } = datumBoundsM(land.datum);
    return { top: high - radiusM + TOP_M, bottom: low - radiusM + BOTTOM_M };
  }
  if (!land?.small) return { top: TOP_M, bottom: BOTTOM_M };
  const f = formOf(land.small.body);
  const { lowM, highM } = boundsOf(f, radiusM);
  return { top: highM, bottom: lowM };
}
export function unevenOf(land: Pick<Land, 'small' | 'datum'> | undefined, radiusM: number): boolean {
  if (land?.datum) return true;
  if (!land?.small) return false;
  const { top, bottom } = endsOf(land, radiusM);
  return Math.max(Math.abs(top), Math.abs(bottom)) > 0.05 * radiusM;
}
export function world(land: Land, radiusM: number, map?: Charter | SettledCharter | Globe): World {
  if (land.small) {
    const { body, stuff } = land.small;
    const form = formOf(body);
    const far = (d: Vector3) => radiusM * formReach(form, d);
    const N = 32, W = N + 1, table = new Float64Array(6 * W * W);
    for (let f = 0, k = 0; f < 6; f++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) {
      table[k] = far(direction(f, 2 * i / N - 1, 2 * j / N - 1));
    }
    const fastFar = (d: Vector3) => {
      const { face, u, v } = faceOf(d), x = (u + 1) / 2 * N, y = (v + 1) / 2 * N;
      const i = Math.min(Math.floor(x), N - 1), j = Math.min(Math.floor(y), N - 1), s = x - i, q = y - j, k = (face * W + j) * W + i;
      return (table[k]! * (1 - s) + table[k + 1]! * s) * (1 - q) + (table[k + W]! * (1 - s) + table[k + W + 1]! * s) * q;
    };
    const { lowM, highM } = boundsOf(form, radiusM);
    const law: CraterLaw = { g: Math.max(land.gravity, 1e-5), mars: false, wear: 0.6, dmin: 0 };
    return settled({ ...land, made: undefined, radiusM, law, inside: FIRST, low: FIRST.low, basins: [], weathered: weathered(climateOf(land)), small: { body, stuff, form, far, fastFar, topM: highM, bottomM: lowM } });
  }
  if (land.made) {
    const emptyLaw: CraterLaw = { g: Math.max(land.gravity, 1e-5), mars: false, wear: 0, dmin: 0 };
    return {
      ...land,
      radiusM,
      made: madeWorld(land.made, radiusM, land.seed),
      small: undefined,
      inside: EMPTY_INSIDE,
      low: FIRST.low,
      law: emptyLaw,
      basins: [],
      weathered: EMPTY_WEATHERED,
    };
  }
  if (land.planet) {
    const emptyLaw: CraterLaw = { g: Math.max(land.gravity, 1e-5), mars: false, wear: 0, dmin: 0 };
    return settled({
      ...land,
      radiusM,
      made: undefined,
      small: undefined,
      inside: EMPTY_INSIDE,
      low: FIRST.low,
      law: emptyLaw,
      basins: [],
      weathered: EMPTY_WEATHERED,
      ...map && !('seasonal' in map) ? { forming: { planet: land.planet, radiusM, globe: map, ...grows(land) && { grown: true } } }
        : { living: { planet: land.planet, radiusM, globe: map ?? globeOf(land.planet, radiusM), ...grows(land) && { grown: true } } },
    });
  }
  const law: CraterLaw = { g: land.gravity, mars: true, wear: 2, dmin: 6,
    ...!land.weathering && { wet: [exposure(3.55), exposure(3.75)] },
    ...land.craterSpanGyr !== undefined && { maxExposurePerKm2: exposure(land.craterSpanGyr) },
  };
  const inside = land.inside === undefined ? FIRST : insideOf(land.inside, land.gravity);
  const wide = basins(radiusM, exposure(land.oldestGyr), law, land.seed + 900).filter(k => k.R < 2e5 || k.n1 > exposure(3.7));
  return settled({ ...land, made: undefined, small: undefined, radiusM, law, inside, low: inside.low, basins: wide, weathered: weathered(land.weathering ?? climateOf(land)) });
}
// source: OURS, a place whose height is recorded lies where it lies before anything of its world is known
export function recordedLie({ place }: Pick<Land, 'place'>): { lie: Lie; level: number } | undefined {
  const level = place && (place.level ?? (place.alien && makersOfPlaces().globeLevel(place.alien.id)));
  return level === undefined || level === null ? undefined : { lie: lieOf(place!, direction), level };
}
function settled(w: World): World {
  if (w.place) { const lie = lieOf(w.place, direction), { radiusM } = w; w.placed = recordedLie(w) ?? { lie, level: groundHeight(w, Math.max(0, Math.round(log2(texelM(radiusM, 0) / 100))))(lie.mid) }; }
  return w;
}

const TWO32 = two(32);

export interface Sheet {
  reliefM?: Float64Array;
  poolsM?: Float32Array;
  skin?: Surface;
  paint?: ReturnType<typeof import('../../made/placed').paint>;
  x0: number; y0: number; nx: number; ny: number;
  h: Float64Array;
  lost: Float32Array; age: Float32Array; fresh: Float32Array; m: Float64Array;
  held: Float32Array; wake: Float32Array;
  rubble: Float32Array;
}
export { reliefOf } from './tangent';
export { FIELDS, RELIEF_FIELDS };

// source: the climate that Almagest solves for Mars (makers/land/planet-sites/living/dry-climate.ts, by latitude and month, 2 January 2027): in the season of the strongest wind it crosses the equator towards the summer side and turns east there, and from 15 degrees on it blows east
// ESTIMATE of how little it strays from that, so that tails of sand lie all one way on one latitude
function wind(d: Vector3, seed: number): Vector3 {
  const e = cross([0, 0, 1], d), n = cross(d, e), a = noise(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, seed + 70), b = noise(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, seed + 74), z = Math.abs(d[2]);
  const v = add(scale(e, 0.9 * smooth(0.1, 0.3, z) * smooth(0.99, 0.9, z) - 2 * d[2] * smooth(0.25, 0.1, z) + 0.2 * a), scale(n, -0.85 * smooth(0.32, 0.1, z) + 0.2 * b));
  return scale(v, 1 / Math.sqrt(dot(v, v) + 0.06));
}
function drawn(p: Vector3, to: Vector3, l0: number, H: number, texel: number, seed: number, lmin: number, which?: (waveM: number) => boolean): number {
  let s = 0;
  const decay = pow2(-H);
  for (let o = 0, l = l0, a = 1; l >= lmin; o++, l /= 2, a *= decay) {
    if (which && !which(l)) continue;
    const w = shown(l, texel);
    if (w <= 0) break;
    let v = 0;
    for (let k = -2; k <= 2; k++) v += noise((p[0] + 0.7 * k * l * to[0]) / l + 0.37 * o, (p[1] + 0.7 * k * l * to[1]) / l + 0.71 * o, (p[2] + 0.7 * k * l * to[2]) / l, seed + o * 131);
    s += w * a * v / 2.8;
  }
  return s;
}
const WAKE = 9, WAKES = 8000;

const BLOCK = 9;
interface Round { texel: number; c: Vector3; r: number; craters: Crater[]; behind: Crater[] }
const near = (k: Crater, c: Vector3, r: number) => len(add(k.c, scale(c, -1))) < r + REACH * k.R;
function* cratersRound(w: World, texel: number, c: Vector3, r: number): Generator<void, Round> {
  const craters = w.basins.filter(k => near(k, c, r)), behind = w.basins.filter(k => k.R < 1.5e5), oldest = exposure(w.oldestGyr), R = w.radiusM;
  yield* gatherSteps(c, r, R, oldest, w.law, w.seed + 901, 2 * texel, craters);
  yield* secondarySteps(c, r, R, oldest, w.law, w.seed + 901, 2 * texel, w.basins, craters);
  craters.sort((a, b) => b.R - a.R || a.id - b.id);
  yield* gatherSteps(c, r, R, oldest, w.law, w.seed + 901, Math.max(WAKES, 4 * texel), behind, WAKE);
  return { texel, c, r, craters, behind };
}
const rounds = new WeakMap<World, Round>();
export function gatherFor(...args: Parameters<typeof gatherForSteps>): void {
  atOnce(gatherForSteps(...args));
}
export function* gatherForSteps(w: World, face: number, level: number, x0: number, y0: number, wide: number): Generator<void, void> {
  if (w.made || w.living || w.forming || w.small) return;
  const R = w.radiusM, at = (x: number, y: number) => scale(direction(face, nodeAt(level, x), nodeAt(level, y)), R), c = at(x0 + wide / 2, y0 + wide / 2);
  const r = 1.02 * Math.max(...[[0, 0], [wide, 0], [0, wide], [wide, wide]].map(([a, b]) => len(add(at(x0 + a!, y0 + b!), scale(c, -1)))));
  rounds.set(w, yield* cratersRound(w, texelM(R, level), c, r));
}
function* cratersOf(w: World, texel: number, c: Vector3, r: number): Generator<void, Pick<Round, 'craters' | 'behind'>> {
  const round = rounds.get(w);
  if (round?.texel !== texel || len(add(c, scale(round.c, -1))) + r > round.r) return yield* cratersRound(w, texel, c, r);
  const touches = (k: Crater): boolean => k.within === undefined ? near(k, c, r) : hypot(k.c[0] - c[0], k.c[1] - c[1], k.c[2] - c[2]) <= r + k.within;
  return { craters: round.craters.filter(touches), behind: round.behind.filter(k => k.within === undefined || touches(k)) };
}
export function sheet(...args: Parameters<typeof sheetSteps>): Sheet {
  return atOnce(sheetSteps(...args));
}
export function* sheetSteps(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number, heightOnly: boolean | 'horizon' = false): Generator<void, Sheet> {
  const trace = w.traces && { index: w.traces.index, forms: [] as HeightForm[], impact: impactTrace(stamp) };
  const out = compose(w, face, level, yield* wild(w, face, level, x0, y0, nx, ny, heightOnly === 'horizon', trace), !!heightOnly);
  if (w.traces && trace) w.traces.forms.push(...heightForms([...trace.impact.forms(), ...trace.forms]));
  return out;
}
// source: OURS, the slope of a place needs the eight points round it and its height does not: the one in the middle of three by three, as sheet has it
export function middleReliefM(w: World, face: number, level: number, x0: number, y0: number): number {
  const planet = w.living ?? w.forming, alone = planet && !w.made && !w.skins?.length && !w.traces && !tape ? livingPlaces(planet, face, level, x0, y0, 3, 3) : undefined;
  alone?.fill(4);
  const page = alone ? compose(w, face, level, alone.sheet) : sheet(w, face, level, x0, y0, 3, 3);
  return (page.reliefM ?? page.h)[4]!;
}
export function sheetPlaces(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number): { sheet: Sheet; fill(i: number): void } {
  const planet = w.living ?? w.forming;
  if (!planet || w.made || w.strewn || w.placed || w.reliefSites?.length || w.skins?.length || w.passages?.length || w.edits?.length || w.changeM || tape) return { sheet: sheet(w, face, level, x0, y0, nx, ny, true), fill() {} };
  const lazy = livingPlaces(planet, face, level, x0, y0, nx, ny), done = new Uint8Array(nx * ny), { datum } = w, { h: reliefM } = lazy.sheet;
  const h = datum ? new Float64Array(nx * ny) : reliefM;
  return { sheet: datum ? { ...lazy.sheet, reliefM, h } : lazy.sheet, fill: i => {
    if (done[i]) return;
    done[i] = 1;
    lazy.fill(i);
    if (datum) h[i] = reliefM[i]! + figureRiseM(datum, w.radiusM, direction(face, nodeAt(level, x0 + i % nx), nodeAt(level, y0 + Math.floor(i / nx))));
  } };
}
function onShape(w: World, s: SmallWorldState, texel: number, at: (x: number, y: number) => Vector3,
  { x0, y0, nx, ny }: Sheet) {
  const R = w.radiusM;
  const surfAt = (x: number, y: number) => { const d = at(x, y); return scale(d, s.far(d)); };
  const mid = surfAt(x0 + (nx - 1) / 2, y0 + (ny - 1) / 2);
  let rad = texel;
  for (const [dx, dy] of [[0, 0], [nx - 1, 0], [0, ny - 1], [nx - 1, ny - 1]]) {
    rad = Math.max(rad, len(add(surfAt(x0 + dx!, y0 + dy!), scale(mid, -1))));
  }
  const oldest = exposure(Math.min(4.1, s.body.ageGyr));
  const craters: Crater[] = [];
  const maxD = 0.25 * R;
  if (2 * texel < maxD) {
    gather(mid, rad * 1.15, R, oldest, w.law, w.seed + 901, Math.max(2 * texel, 0.05), craters, REACH, s.fastFar);
    for (let i = craters.length - 1; i >= 0; i--) if (2 * craters[i]!.R > maxD) craters.splice(i, 1);
    craters.sort((a, b) => b.R - a.R || a.id - b.id);
  }
  const roughScale = Math.min(R * 0.015, Math.max(0.25, R * 0.008 * (0.4 + s.form.blocks)));
  return { craters, oldest, roughScale, shape: s };
}

interface GroundTrace {
  readonly index: number;
  readonly forms: HeightForm[];
  readonly impact: ReturnType<typeof impactTrace<Ground>>;
}

function* wild(w: World, face: number, level: number, x0: number, y0: number, nx: number, ny: number, horizon: boolean, trace?: GroundTrace): Generator<void, Sheet> {
  if (w.made) return yield* madeHeightSteps(w.made, face, level, x0, y0, nx, ny, horizon);
  const planet = w.living ?? w.forming;
  if (planet) return yield* livingSheetSteps(planet, face, level, x0, y0, nx, ny);
  const n = nx * ny, out: Sheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: new Float32Array(n), age: new Float32Array(n), fresh: new Float32Array(n), held: new Float32Array(n), wake: new Float32Array(n), rubble: new Float32Array(n), m: new Float64Array(n * FIELDS) };
  const R = w.radiusM, texel = texelM(R, level), at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y));
  const body = w.small && onShape(w, w.small, texel, at, out);
  if (!body) plateRelief(w, out, texel, at, trace);
  const reach = (x: number, y: number, wx: number, wy: number): { c: Vector3; r: number; farM?: number[] } => {
    const c = scale(at(x + wx / 2, y + wy / 2), R);
    let r = 0;
    for (const [a, b] of [[0, 0], [wx, 0], [0, wy], [wx, wy]]) r = Math.max(r, len(add(scale(at(x + a!, y + b!), R), scale(c, -1))));
    return { c, r: 1.02 * r };
  };
  // source: OURS, a small body's ground lies at its own distance from the middle at each place, so the corners do not bound a block of it
  const around = (x: number, y: number, wx: number, wy: number): { c: Vector3; r: number; farM?: number[] } => {
    const points: Vector3[] = [], farM: number[] = [];
    for (let b = 0; b < wy; b++) for (let a = 0; a < wx; a++) { const d = at(x + a, y + b), m = body!.shape.far(d); farM.push(m); points.push(scale(d, m)); }
    const c = points[points.length >> 1]!;
    return { c, farM, r: 1.0001 * Math.max(...points.map(p => len(add(p, scale(c, -1))))) };
  };
  const all = reach(x0, y0, nx - 1, ny - 1), { craters, behind } = body ? { craters: body.craters, behind: [] } : yield* cratersOf(w, texel, all.c, all.r);
  const tails: { k: Crater; to: Vector3; side: Vector3; long: number }[] = [];
  for (const k of behind) if (k.left > 0.2 && len(add(k.c, scale(all.c, -1))) < all.r + WAKE * k.R) {
    const c = unit(k.c), blows = wind(c, w.seed), to = unit(blows), u = hash4(k.id | 0, 1, 1, w.seed) / TWO32;
    if (u < 0.55 * len(blows)) tails.push({ k, to, side: cross(c, to), long: 3 + (WAKE - 3) * u / 0.55 });
  }
  tails.sort((a, b) => b.k.R - a.k.R || a.k.id - b.k.id);
  const broadly = tape && new Float64Array(n), cratered = tape && new Float64Array(n);
  for (let by = 0; by < ny; by += BLOCK) for (let bx = 0; bx < nx; bx += BLOCK) {
    yield;
    const wx = Math.min(BLOCK, nx - bx), wy = Math.min(BLOCK, ny - by), c = body ? around(x0 + bx, y0 + by, wx, wy) : reach(x0 + bx, y0 + by, wx - 1, wy - 1), some = craters.filter(k => near(k, c.c, c.r)), blown = tails.filter(t => len(add(t.k.c, scale(c.c, -1))) < c.r + WAKE * t.k.R);
    for (let y = by; y < by + wy; y++) for (let x = bx; x < bx + wx; x++) {
      const i = y * nx + x, o = i * FIELDS, d = at(x0 + x, y0 + y);
      const radiusM = c.farM?.[(y - by) * wx + x - bx] ?? R;
      if (body) {
        out.m[o] = radiusM - R;
        out.m[o + RELIEF_FIELDS.relief] = 0.4 + body.shape.form.blocks;
        out.m[o + RELIEF_FIELDS.age] = body.oldest;
      }
      const p = scale(d, radiusM), age = out.m[o + RELIEF_FIELDS.age]!, rough = out.m[o + RELIEF_FIELDS.relief]!;
      lost.v = 0;
      const g: Ground = { h: 0, n1: age, fresh: 0, rubble: 0, cover: [] };
      stampPatchCraters(some, p, texel, g, age, trace?.index === i ? trace.impact.stamp : stamp);
      if (broadly) { broadly[i] = out.m[o]!; cratered![i] = out.m[o]! + g.h; }
      const fine = body
        ? fbm(p, Math.max(R * 0.08, 2), body.roughScale, 0.78, texel, w.seed + 130, 0.01)
        : (ridges(p, 48000, 700 * Math.max(rough, 0.03), 0.8, texel, w.seed + 100, 40)
          + fbm(p, 40, 0.5 * (0.35 + rough), 0.8, texel, w.seed + 130, 0.01)) * Math.min(1, R / 2.5e5);
      const flows = body || !w.inside.shields.length ? 0 : TONGUE_M * shieldFlows(w.inside.shields, R, d, texel, w.seed + 90).tongues;
      if (flows && trace?.index === i) trace.forms.push(tongueForm(flows, w));
      const heightM = out.m[o]! + g.h + fine + flows;
      out.h[i] = body ? Math.max(heightM, -0.95 * R) : heightM;
      out.lost[i] = lost.v + lostCraterSlope(texel, g.n1, w.law);
      out.age[i] = g.n1; out.fresh[i] = sat(g.fresh); out.rubble[i] = body ? sat(Math.max(g.rubble, body.shape.form.blocks)) : g.rubble;
      let clear = 1, dry = 1;
      for (const { k, to, side, long } of blown) {
        const q = scale(add(p, scale(k.c, -1)), 1 / k.R), s = dot(q, to), t = dot(q, side), r = hypot(s, t);
        if (Math.abs(t) > 1.5 || s > long || s < -0.8) continue;
        const f = noise(s * 0.9, t * 3.1, k.ph, k.id | 0), edge = 0.85 * Math.sqrt(Math.max(1 - s / long, 0)) + 0.1 * f;
        if (s > 0 && s < long && r > 0.9) clear *= 1 - smooth(edge + 0.3, edge - 0.3, Math.abs(t) + 0.16 * shown(k.R / 7, texel) * noise(s * 1.3, t * 7, k.ph, (k.id | 0) + 1)) * pow(1 - s / long, 0.8) * smooth(0.9, 1.2, r);
        // source: ESTIMATE after the dark dunes on the floors of Martian craters: the wind heaps sand against the wall it blows to, in a bow as broad as the floor, and leaves dust on the other side
        if (r < 0.85) dry *= 1 - smooth(0.5, 0.22, hypot(s - 0.42 + 0.35 * t * t, 0.62 * t) + 0.06 * shown(k.R / 6, texel) * noise(s * 6, t * 6, k.ph, (k.id | 0) + 2) + 0.05 * f);
      }
      out.wake[i] = 1 - clear; out.held[i] = 1 - dry;
    }
  }
  if (tape) {
    const rough = (values: Float64Array) => ({ kind: 'height' as const, width: nx, height: ny, values });
    tape.step(body ? 'shape' : 'plates: highlands, swells, rift', body ? body.shape.form : { inside: w.inside }, { height: broadly }, rough(broadly!));
    tape.step('craters', { gathered: craters.length, oldestGyr: w.oldestGyr, law: w.law }, { height: cratered }, rough(cratered!));
    tape.step(body ? 'wear: fine relief' : 'wear: ridges, fine relief and wind', { tails: tails.length }, { height: out.h, sand: out.held, wake: out.wake }, rough(out.h.slice()));
  }
  return out;
}

function between(h: Float64Array, o: number, side: number, a: number, b: number): number {
  return (h[o]! * (1 - a) + h[o + 1]! * a) * (1 - b) + (h[o + side]! * (1 - a) + h[o + side + 1]! * a) * b;
}

export function groundRelief(w: World, level: number) {
  return groundHeight(w.datum ? { ...w, datum: undefined } : w, level);
}

export function groundHeight(w: World, level: number): (d: Vector3) => number {
  const n = CELLS / 2 * two(level), last = [-1, -1, -1];
  let h: Float64Array;
  return d => {
    const { face, u, v } = faceOf(d), x = (u + 1) * n, y = (v + 1) * n, i = Math.min(Math.floor(x), 2 * n - 1), j = Math.min(Math.floor(y), 2 * n - 1), a = x - i, b = y - j;
    if (face !== last[0] || i !== last[1] || j !== last[2]) { h = sheet(w, face, level, i, j, 2, 2).h; last.splice(0, 3, face, i, j); }
    return between(h, 0, 2, a, b);
  };
}

export const DRY = ['basalt', 'sandstone', 'dust', 'stained soil', 'dark sand', 'shale'] as const;
export const RUSTY = ['rusty rock', 'rusty beds', 'rust dust', 'rusty soil', 'rusty sand', 'dusty rock'] as const;
export const listOf = (land: { planet?: Planet; made?: MadeKind | MadeWorld; rusty?: boolean }): readonly Substance[] => land.made && !painted(land.made) ? madeList(land.made) : land.planet || land.made ? LIVE : land.rusty ? RUSTY : DRY;
export interface Matter {
  share: Float64Array;
  loose: number;
  cover: [number, number, number, number];
  wet?: number;
  water?: number;
}
const LIES = new Float64Array(4);
const below = (x: number) => 1 / (1 + exp(-1.7 * x));

// source: the albedo map of TES (Christensen et al. 2001; Planetary Data System, global_albedo_8ppd) has two humps between 55 degrees south and north, at .14 and .25, and fewer places between.
// source: Kok et al. 2012, The physics of wind-blown sand and dust, section 4: dust clings too fast for the wind alone and is thrown up by sand that hops. So where sand moves a place is swept, and where it does not dust buries it.
// ESTIMATE of how still it must be, so that as much of the world is bright as TES found there, and of how much dust lies on either. Where sand comes in thinly a border is a wide mixture, in streaks along the wind, and where the ground itself stops it, a sharp one.
// Dust holds on slopes up to those on which loose ground slides, so mountains show through it by their shade and not by a line round each; what it leaves bare there is rock and no sand.
const LIFTED = 0.1, SWEPT = 0.12, MIXED = 0.5, STREAKED = 0.45, ROCK = [0, 1, 5] as const;
function sweptOrBuried(q: Float64Array, still: number, streaks: number, unseen: number, tan: number, fresh: number, waves: number, mottle: number, mixes: number) {
  const wide = SWEPT + MIXED * smooth(-0.3, 0.5, mixes) + unseen, settled = smooth(-wide, wide, still - LIFTED + STREAKED * (wide - SWEPT) * streaks), thin = 0.03 + 0.42 * sat(0.32 + 0.75 * mottle), thick = 1 - 0.46 * sat(0.66 - 0.45 * waves - 0.35 * mottle);
  const steep = smooth(0.12, 0.5, tan), cover = mix(thin, thick, settled) * (1 - 0.4 * steep) * smooth(0.75, 0.45, tan) * (1 - 0.8 * fresh), others = (1 - cover) / Math.max(1 - q[2]!, 1e-6);
  for (let n = 0; n < 6; n++) q[n] = n === 2 ? cover : q[n]! * others;
  const grains = 0.8 * steep * (q[3]! + q[4]!), rock = ROCK.reduce<number>((sum, n) => sum + q[n]!, 0);
  q[3]! *= 1 - 0.8 * steep; q[4]! *= 1 - 0.8 * steep;
  if (rock > 1e-6) for (const n of ROCK) q[n]! *= 1 + grains / rock;
  else q[5]! += grains;
}

// source: ESTIMATE of each part. Thin air on high ground lifts no sand (Kok et al. 2012, the threshold grows as the air thins), so a high swell keeps its dust; wind that falls down the slope between high and low land sweeps it; sand gathers in low floors and is thrown up there.
// Winds of the middle latitudes are the strongest (dry-climate.ts). What the forms leave open goes by the ragged waves, which stand for where sand comes from.
function stillness(h: number, low: number, rift: number, local: number, z: number, waves: number, streaks: number): number {
  return 1.0 * smooth(1800, 4200, h) + 0.1 * low - 2 * low * (1 - low) - 0.4 * rift + (local < 0 ? 0.18 : 0.25) * local + 0.7 * smooth(0.5, 0.2, z) - 0.3 * smooth(0.25, 0.45, z) * smooth(0.95, 0.75, z) + 0.62 * waves + 0.05 * streaks;
}

// source: OURS, what a place on dry ground has from its wide surroundings alone: ten noises with so many waves to a radian, the wind, and the bands of what the wind drew out
const NOISES = [[14, 41], [90, 42], [5, 43], [1.7, 47], [4.1, 48], [5.3, 49], [26, 73], [3.3, 51], [21, 52], [40, 53]] as const, WIND_AT = NOISES.length, DRAWN_AT = WIND_AT + 3, RAGGED_AT = DRAWN_AT + 1, BROAD = RAGGED_AT + 1;
const DRAWN_FROM_M = 80e3, DRAWN_TO_M = 300;
// source: Mandelbrot 1983, a border is ragged at every size where what makes it has waves of every size, each so much weaker as it is shorter; ESTIMATE of how much, and of the widest against the radius of the world
const RAGGED_WIDE = 0.6, RAGGED_H = 0.62, RAGGED_TO_M = 300;
function ragged(w: World, d: Vector3, texel: number, which?: (waveM: number) => boolean): number {
  let s = 0;
  for (let o = 0, l = RAGGED_WIDE * w.radiusM, a = 1; l >= RAGGED_TO_M; o++, l /= 2, a *= pow2(-RAGGED_H)) {
    const seen = which && !which(l) ? 0 : shown(l, texel), f = w.radiusM / l;
    if (seen > 0) s += seen * a * noise(d[0] * f + 0.37 * o, d[1] * f + 0.71 * o, d[2] * f + 0.13 * o, w.seed + 300 + o);
  }
  return s;
}
// source: wind(), its steps with the latitude are narrower than its noise; ESTIMATE, a quarter of a radian
const WIND_WAVES = 4;
const noiseOf = (w: World, d: Vector3, k: number) => { const [f, seed] = NOISES[k]!; return noise(d[0] * f, d[1] * f, d[2] * f, w.seed + seed); };
const drawnOf = (w: World, d: Vector3, blows: Vector3, texel: number, which?: (waveM: number) => boolean) => drawn(scale(d, w.radiusM), blows, DRAWN_FROM_M, 0.55, texel, w.seed + 50, DRAWN_TO_M, which);

// source: a wave of height 1 that is passed on in straight lines between n places along it is wrong by at most (2 pi / n)^2 / 8 of its height, 2 % for 16
const PLACES_A_WAVE = 16;
const nodeLevelOf = (radiusM: number, waveM: number) => Math.max(0, Math.ceil(log2(texelM(radiusM, 0) * PLACES_A_WAVE / waveM)));

export function broadOver(w: World, { face, level, i, j }: TileAt, from: number, side: number): ((x: number, y: number) => Float64Array) | undefined {
  if (w.living || w.small || w.minerals) return undefined;
  const { radiusM } = w, texel = texelM(radiusM, level), slow = (waveM: number) => level > nodeLevelOf(radiusM, waveM) + 1, all = new Float64Array(BROAD * side * side);
  const wayAt = (at: number, x: number, y: number) => direction(face, nodeAt(at, x), nodeAt(at, y));
  const pass = (at: number, wide: number, into: number, value: (d: Vector3, out: Float64Array) => void) => {
    const step = two(level - at), x0 = i * CELLS + from, y0 = j * CELLS + from, a0 = Math.floor(x0 / step), b0 = Math.floor(y0 / step);
    const across = Math.floor((x0 + side - 1) / step) - a0 + 2, down = Math.floor((y0 + side - 1) / step) - b0 + 2, nodes = new Float64Array(wide * across * down), own = new Float64Array(wide);
    for (let b = 0; b < down; b++) for (let a = 0; a < across; a++) { value(wayAt(at, a0 + a, b0 + b), own); nodes.set(own, wide * (b * across + a)); }
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const u = (x0 + x) / step - a0, v = (y0 + y) / step - b0, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, k0 = wide * (b * across + a), k1 = k0 + wide * across, to = BROAD * (y * side + x) + into;
      for (let k = 0; k < wide; k++) all[to + k]! += (1 - t) * ((1 - s) * nodes[k0 + k]! + s * nodes[k0 + wide + k]!) + t * ((1 - s) * nodes[k1 + k]! + s * nodes[k1 + wide + k]!);
    }
  };
  const quick = NOISES.flatMap(([f], k) => slow(radiusM / f) ? [] : [k]), windWave = radiusM / WIND_WAVES;
  for (const [k, [f]] of NOISES.entries()) if (slow(radiusM / f)) pass(nodeLevelOf(radiusM, radiusM / f), 1, k, (d, out) => { out[0] = noiseOf(w, d, k); });
  if (slow(windWave)) pass(nodeLevelOf(radiusM, windWave), 3, WIND_AT, (d, out) => { out.set(wind(d, w.seed)); });
  for (let waveM = DRAWN_FROM_M; waveM >= DRAWN_TO_M; waveM /= 2) if (slow(waveM)) pass(nodeLevelOf(radiusM, waveM), 1, DRAWN_AT, (d, out) => { out[0] = drawnOf(w, d, wind(d, w.seed), 0, l => l === waveM); });
  for (let waveM = RAGGED_WIDE * radiusM; waveM >= RAGGED_TO_M; waveM /= 2) if (slow(waveM)) pass(nodeLevelOf(radiusM, waveM), 1, RAGGED_AT, (d, out) => { out[0] = ragged(w, d, 0, l => l === waveM); });
  return (x, y) => {
    const near = all.subarray(BROAD * ((y - from) * side + x - from), BROAD * ((y - from) * side + x - from + 1)), d = wayAt(level, i * CELLS + x, j * CELLS + y);
    for (const k of quick) near[k] = noiseOf(w, d, k);
    if (!slow(windWave)) near.set(wind(d, w.seed), WIND_AT);
    near[DRAWN_AT]! += drawnOf(w, d, [near[WIND_AT]!, near[WIND_AT + 1]!, near[WIND_AT + 2]!], texel, waveM => !slow(waveM));
    near[RAGGED_AT]! += ragged(w, d, texel, waveM => !slow(waveM));
    return near;
  };
}
const HERE = new Float64Array(BROAD);
function broadAt(w: World, d: Vector3, texel: number) {
  for (let k = 0; k < NOISES.length; k++) HERE[k] = noiseOf(w, d, k);
  const blows = wind(d, w.seed);
  HERE.set(blows, WIND_AT);
  HERE[DRAWN_AT] = drawnOf(w, d, blows, texel);
  HERE[RAGGED_AT] = ragged(w, d, texel);
  return HERE;
}

export function matter(w: World, d: Vector3, s: Sheet, i: number, rise: Vector3, texel: number, out: Matter, near?: Float64Array): void {
  out.water = s.poolsM ? waterCode(s.poolsM[i]!) : undefined;
  if (w.living) return livingMatter(w.living, d, s as LivingSheet, i, rise, texel, out);
  if (w.small) {
    const tan = len(rise), fresh = sat(0.75 * s.fresh[i]!), rubble = s.rubble[i]!;
    const steepRock = smooth(0.45, 0.9, tan);
    const bare = sat(Math.max(steepRock, fresh, 0.25 * rubble));
    const dark = 1 - STUFF[w.small.stuff].albedo;
    const q = out.share;
    q.fill(0);
    q[0] = bare * (0.65 + 0.35 * dark);
    q[1] = bare * (0.35 - 0.35 * dark);
    q[2] = (1 - bare) * (0.35 + 0.35 * (1 - dark));
    q[3] = (1 - bare) * 0.25 * dark;
    q[4] = Math.max(0, 1 - q[0] - q[1] - q[2] - q[3]);
    out.loose = sat(1 - bare);
    const k = clamp(w.small.form.blocks * (1 - 0.4 * steepRock) + 0.2 * fresh, 0.01, 0.55);
    out.cover = stoneBands(k);
    return;
  }
  const wide = near ?? broadAt(w, d, texel), blows: Vector3 = [wide[WIND_AT]!, wide[WIND_AT + 1]!, wide[WIND_AT + 2]!];
  const o = i * FIELDS, m = s.m, h = (s.reliefM ?? s.h)[i]!, seed = w.seed, tan = len(rise), rubble = s.rubble[i]!;
  const spread = Math.sqrt(s.lost[i]! / 2 + 0.0016), wall = below((tan - 0.5) / spread), rift = m[o + RELIEF_FIELDS.rift]!, low = m[o + RELIEF_FIELDS.low]!, fresh = 0.75 * s.fresh[i]!;
  const pile = h + 420 * wide[0]! + 90 * wide[1]!, bed = (thick: number, k: number) => shown(2 * thick, texel * Math.max(tan, 0.02)) * noise(0.5, 0.5, pile / thick, seed + k);
  const laid = sat(0.25 + 0.5 * smooth(0.02, 0.35, rift) + 0.25 * smooth(0.5, 1.5, wide[2]!) + 0.3 * low - 0.25), hard = sat(0.5 + 0.35 * bed(900, 44) + 0.3 * bed(210, 45) + 0.25 * bed(38, 46));
  const local = clamp((h - m[o]!) / 1200, -1, 1), still = stillness(h, low, rift, local, Math.abs(d[2]), wide[RAGGED_AT]!, wide[DRAWN_AT]!);
  const calm = still - 1.1 * tanh(still / 0.4) * s.wake[i]!, climbs = smooth(0.55, 0.3, tan), much = 0.1 * exp(-1.9 * calm) + 0.5 * m[o + RELIEF_FIELDS.sand]! * rift + 0.6 * s.held[i]!, supply = climbs * much / (1 + 0.8 * much);
  LIES.fill(0);
  for (const [t, q] of [[tan, 0.5], [Math.abs(tan - 1.2 * spread), 0.25], [tan + 1.2 * spread, 0.25]] as const) { lies(w.weathered, 0, t, supply, h, q * (1 - laid), LIES); lies(w.weathered, 1, t, supply, h, q * laid, LIES); }
  const rock = LIES[0]!, coat = LIES[1]!, moving = LIES[2]!;
  const bare = Math.max(rock, fresh, 0.3 * rubble), rest = (1 - bare) / Math.max(1 - rock, 1e-6);
  const veil = clamp(1 + 0.22 * wide[5]! + 0.12 * wide[6]! - 0.25 * local - 1.6 * clamp(dot(rise, blows), -0.25, 0.35) - 0.45 * rubble, 0.15, 1.45), dust = Math.min(coat * veil, 1 - moving - rock) * rest, sand = moving * rest, soil = Math.max(1 - bare - dust - sand, 0);
  const old = sat(0.55 + 0.4 * wide[7]! + 0.2 * wide[8]!) * smooth(1e-4, 4e-3, s.age[i]!);
  const q = out.share;
  q[0] = bare * (1 - laid);
  q[1] = bare * laid * hard;
  q[2] = dust;
  q[3] = soil * old + 0.1 * bare * laid;
  q[4] = sand + soil * (1 - old);
  q[5] = 0.9 * bare * laid * (1 - hard);
  if (w.rusty) {
    const shield = shieldFlows(w.inside.shields, w.radiusM, d, texel, seed + 90), unseen = 0.3 * 0.62 * pow(Math.min(1, 3 * texel / (RAGGED_WIDE * w.radiusM)), RAGGED_H);
// source: OURS, waves of every width that belong to no form: 4 to 90 to a radian, each so much weaker as it is shorter
    const mottle = 0.5 * wide[4]! + 0.45 * wide[2]! + 0.27 * wide[0]! + 0.19 * wide[6]! + 0.15 * wide[9]! + 0.1 * wide[1]!;
    sweptOrBuried(q, calm - 0.8 * s.held[i]! - 1.3 * shield.foot, wide[DRAWN_AT]!, unseen, tan, fresh, wide[RAGGED_AT]!, mottle + 0.07 * wide[DRAWN_AT]! + 0.35 * local + 0.4 * shield.tongues, 0.6 * wide[3]! - 0.5 * wide[7]! + 0.4 * wide[5]! - 0.3 * wide[8]!);
  }
  out.loose = sat(1 - bare);
  // source: Golombek & Rapp 1997
  const k = clamp(0.045 * exp(0.5 * wide[9]!) * (1 - 0.8 * q[2]!) * (1 - 0.9 * sand) + 0.37 * fresh + 0.12 * rubble + 0.2 * wall * (1 - wall) * 4, 0.002, 0.4);
  out.cover = stoneBands(k);
}

export function heightsOf(w: World, radiusM: number): (d: Vector3, cellM: number) => number {
  const kept = new Map<string, Float64Array>(), side = CELLS + 1;
  return (d, cellM) => {
    const level = Math.max(0, Math.round(log2(texelM(radiusM, 0) / cellM))), n = CELLS / 2 * two(level), { face, u, v } = faceOf(d), x = Math.min((u + 1) * n, 2 * n - 1e-6), y = Math.min((v + 1) * n, 2 * n - 1e-6), i = Math.floor(x / CELLS), j = Math.floor(y / CELLS), key = `${level}/${face}/${i}/${j}`;
    let h = kept.get(key); if (!h) kept.set(key, h = sheet(w, face, level, i * CELLS, j * CELLS, side, side).h as Float64Array);
    const p = Math.floor(x) - i * CELLS, q = Math.floor(y) - j * CELLS, a = x - Math.floor(x), b = y - Math.floor(y), o = q * side + p;
    return between(h, o, side, a, b);
  };
}
