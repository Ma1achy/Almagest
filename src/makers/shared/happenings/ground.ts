import { byName, draw, inCell } from '../../../core/random/chain';
import { direction } from '../../../core/math/geometry/cube';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { YEAR_S, seconds, steps } from '../../../universe/time/clock';
import { exp, log, pow } from '../../../core/math/det';
import { EARTH_M } from '../../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { drawnBetween, tooManyFor, type Drawn, type Source } from './chance';
import { inArea, overlaps, type Area, type Happening, type HappeningLaw, type Span, type Told, type TooMany } from './record';

const TEN = log(10), YEARLY = 1 / YEAR_S, DAY_S = 86400;
export const steeperBy = (least: number, most: number, slope: number, share: number): number => least - log(1 - share * (1 - exp(-slope * TEN * (most - least)))) / (slope * TEN);

export interface QuakeMap { readonly nodesAcross: number; readonly yearlyPer10000Km2: ArrayLike<number> }
export interface WorldGround { readonly address: string; readonly seed: number; readonly radiusM: number }

// source: PRIOR, quakes of magnitude 5 and more a year on 10000 km2 far from any edge of a plate: one or two in a hundred of Earth's, by its heat flow of 0.09 W/m2; a shell in one piece has no others
export const quakesAwayFromEdges = (heatWm2: number): number => 0.0004 * Math.max(0.1, heatWm2 / 0.09);

const FACE_CELLS = 8, LEVEL = 3, SMALL_AREA_M2 = 1e10;
const density = (u: number, v: number) => 1 / Math.sqrt(1 + u * u + v * v) ** 3;
const nearestTo0 = (from: number, to: number) => from > 0 ? from : to < 0 ? to : 0;

interface QuakeCell { face: number; i: number; j: number; mostYearly: number; most: number; middle: Vector3; reachM: number }
function quakeCells({ radiusM }: WorldGround, { nodesAcross: n, yearlyPer10000Km2 }: QuakeMap): QuakeCell[] {
  const cells: QuakeCell[] = [], step = n / FACE_CELLS, wide = 2 / FACE_CELLS;
  for (let face = 0; face < 6; face++) for (let j = 0; j < FACE_CELLS; j++) for (let i = 0; i < FACE_CELLS; i++) {
    let most = 0;
    for (let y = j * step; y <= (j + 1) * step; y++) for (let x = i * step; x <= (i + 1) * step; x++) most = Math.max(most, yearlyPer10000Km2[(face * (n + 1) + y) * (n + 1) + x]!);
    const u = i * wide - 1, v = j * wide - 1, areaM2 = wide * wide * density(nearestTo0(u, u + wide), nearestTo0(v, v + wide)) * radiusM * radiusM;
    if (most > 0) cells.push({ face, i, j, mostYearly: most * areaM2 / SMALL_AREA_M2, most, middle: direction(face, u + wide / 2, v + wide / 2), reachM: wide * Math.SQRT1_2 * radiusM });
  }
  return cells;
}
function placeInCell(map: QuakeMap, cell: QuakeCell, mostPer10000Km2: number) {
  const { nodesAcross: n, yearlyPer10000Km2 } = map, wide = 2 / FACE_CELLS, u0 = cell.i * wide - 1, v0 = cell.j * wide - 1, most = density(nearestTo0(u0, u0 + wide), nearestTo0(v0, v0 + wide)) * mostPer10000Km2;
  return (seed: number): Vector3 | undefined => {
    const u = u0 + wide * draw(seed, 'happenings.place', 0), v = v0 + wide * draw(seed, 'happenings.place', 1);
    const here = yearlyPer10000Km2[(cell.face * (n + 1) + Math.round((v + 1) * n / 2)) * (n + 1) + Math.round((u + 1) * n / 2)]!;
    return draw(seed, 'happenings.stands') * most < density(u, v) * here ? direction(cell.face, u, v) : undefined;
  };
}

// source: Gutenberg and Richter 1944, a tenth as many for each step of magnitude; the map counts those of 5 and more (makers/land/terrain/geology `quakes`).
const MAP_MAGNITUDE = 5, FALL = 1, GREATEST = 9.5;
const BANDS = [[3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, GREATEST]] as const;
const atLeast = (m: number) => pow(10, -FALL * (m - MAP_MAGNITUDE));
// source: Wells and Coppersmith 1994, length of the break by magnitude, all kinds of slip.
export const breakM = (magnitude: number) => 1000 * pow(10, 0.69 * magnitude - 3.22);
// source: breaks run at some 0.8 of the speed of shear waves in the crust, 2.7 km/s.
const BREAK_MPS = 2700;

// source: Reasenberg and Jones 1989, Science 243, 1173: aftershocks of magnitude M and more a day, 10^(a + b (Mm - M)) (t + c)^-p, middle values for California.
const AFTER = { a: -1.67, b: 0.91, p: 1.08, cDays: 0.05, days: 100, below: 2 };
const wane = (days: number) => pow(days + AFTER.cDays, 1 - AFTER.p);
const AFTER_MEAN = pow(10, AFTER.a + AFTER.b * AFTER.below) * (wane(0) - wane(AFTER.days)) / (AFTER.p - 1), MOST_AFTER = 64;

const lasting = (lengthS: number, start: bigint) => { const end = start + steps(lengthS); return { start, peak: start + (end - start) / 2n, end }; };
function shaken(id: string, start: bigint, magnitude: number, place: Vector3, why: string, parent?: string): Happening {
  return { id, kind: parent ? 'aftershock' : 'quake', label: `${parent ? 'Aftershock' : 'Quake'} of magnitude ${magnitude.toFixed(1)}`, ...lasting(breakM(magnitude) / BREAK_MPS, start), strength: magnitude, unit: 'Mw', onGround: place, reachM: breakM(magnitude), why, ...parent && { parent } };
}
function beside(place: Vector3, awayM: number, turn: number, radiusM: number): Vector3 {
  const a = Math.abs(place[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], dot = place[0] * a[0]! + place[1] * a[1]!, e = a.map((x, k) => x - dot * place[k]!), l = Math.sqrt(e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2), [x, y, z] = e.map(q => q / l) as Vector3;
  const n: Vector3 = [place[1] * z - place[2] * y, place[2] * x - place[0] * z, place[0] * y - place[1] * x], u = 2 * turn - 1, way = Math.sqrt(1 - u * u), t = awayM / radiusM;
  const p = [0, 1, 2].map(k => place[k]! + t * (u * [x, y, z][k]! + way * n[k]!)), s = Math.sqrt(p[0]! ** 2 + p[1]! ** 2 + p[2]! ** 2);
  return [p[0]! / s, p[1]! / s, p[2]! / s];
}
export function aftershocksOf(main: Happening, seed: number, radiusM: number): Happening[] {
  let left = exp(-AFTER_MEAN), sum = left, many = 0;
  for (const share = draw(seed, 'happenings.after'); share >= sum && many < MOST_AFTER;) { many++; left *= AFTER_MEAN / many; sum += left; }
  return Array.from({ length: many }, (_, k) => {
    const at = (use: string) => draw(seed, use, k), days = pow(wane(0) - at('happenings.after-date') * (wane(0) - wane(AFTER.days)), 1 / (1 - AFTER.p)) - AFTER.cDays;
    const magnitude = steeperBy(main.strength - AFTER.below, main.strength, AFTER.b, at('happenings.after-size'));
    return shaken(`${main.id}+${k}`, main.start + steps(DAY_S * Math.max(0, days)), magnitude, beside(main.onGround!, 0.5 * main.reachM! * at('happenings.after-away'), at('happenings.after-turn'), radiusM), 'the ground settles after a greater quake', main.id);
  });
}

export function quakes(world: WorldGround, map: QuakeMap): HappeningLaw {
  const cells = quakeCells(world, map), own = byName(world.seed, 'stand', 'quake');
  const sourcesOf = (band: number, area?: Area): Source[] => {
    const [least, most] = BANDS[band]!, share = atLeast(least) - (most === GREATEST ? 0 : atLeast(most));
    return cells.filter(c => !area || inArea(world.radiusM, c.middle, { middle: area.middle, radiusM: area.radiusM + c.reachM + breakM(most) })).map(c => ({
      key: `${world.address}/quake/${band}/${c.face}.${c.i}.${c.j}`, seed: inCell(own, 'stand', c.face, LEVEL, c.i, c.j, band), ratePerS: c.mostYearly * share * YEARLY, placeOf: placeInCell(map, c, c.most),
    }));
  };
  const mainOf = (band: number, { id, seed, start, place }: Drawn): Happening => shaken(id, start, steeperBy(BANDS[band]![0], BANDS[band]![1], FALL, draw(seed, 'happenings.size')), place, 'plates move against each other here');
  return {
    kind: 'quake', everyS: YEAR_S / Math.max(1e-9, cells.reduce((sum, c) => sum + c.mostYearly, 0) * atLeast(BANDS[0][0])),
    between(span: Span): Told {
      const found: Happening[] = [], tooMany: TooMany[] = [], keep = (h: Happening) => { if (overlaps(h, span) && (!span.area || inArea(world.radiusM, h.onGround!, span.area))) found.push(h); };
      BANDS.forEach(([least, most], band) => {
        if (span.least !== undefined && most <= span.least) return;
        const sources = sourcesOf(band, span.area), before = steps(breakM(most) / BREAK_MPS + (least >= MAP_MAGNITUDE ? AFTER.days * DAY_S : 0)), about = tooManyFor(sources, seconds(span.to - span.from + before));
        if (about !== undefined) { tooMany.push({ kind: 'quake', about, what: `quakes of magnitude ${least} to ${most}` }); return; }
        for (const one of drawnBetween(sources, { from: span.from - before, to: span.to })) {
          const main = mainOf(band, one);
          keep(main);
          if (least >= MAP_MAGNITUDE) aftershocksOf(main, one.seed, world.radiusM).forEach(keep);
        }
      });
      return { happenings: found, tooMany };
    },
  };
}

export interface Volcano { readonly place: Vector3; readonly number: number }
export interface VolcanicWorld extends WorldGround { readonly heatWm2: number; readonly volcanoes: readonly Volcano[] }
// source: Newhall and Self 1982 and Simkin and Siebert 1994, from memory, PRIOR: some 30 eruptions a year of index 2 and more on Earth, one of index 7 in a thousand years, half over within seven weeks.
const ERUPTIONS = { yearly: 30, least: 2, most: 8, fall: 0.9, halfOverDays: 49, earthWm2: 0.092 }, LONGEST_LIVES = 33;
export function eruptions(world: VolcanicWorld): HappeningLaw {
  const yearly = ERUPTIONS.yearly * world.heatWm2 / ERUPTIONS.earthWm2 * (world.radiusM / EARTH_M) ** 2, own = byName(world.seed, 'stand', 'eruption'), ratePerS = yearly * YEARLY / Math.max(1, world.volcanoes.length);
  const all: Source[] = world.volcanoes.map(({ place, number }) => ({ key: `${world.address}/eruption/${number}`, seed: byName(own, 'individual', String(number)), ratePerS, placeOf: () => place }));
  const before = steps(ERUPTIONS.halfOverDays * DAY_S * LONGEST_LIVES);
  return {
    kind: 'eruption', everyS: all.length ? YEAR_S / yearly : Infinity,
    between(span: Span): Told {
      const sources = span.area ? all.filter((_, k) => inArea(world.radiusM, world.volcanoes[k]!.place, span.area!)) : all, about = tooManyFor(sources, seconds(span.to - span.from + before));
      if (about !== undefined) return { happenings: [], tooMany: [{ kind: 'eruption', about, what: 'eruptions' }] };
      const found: Happening[] = [];
      for (const { id, seed, start, place } of drawnBetween(sources, { from: span.from - before, to: span.to })) {
        const index = steeperBy(ERUPTIONS.least, ERUPTIONS.most, ERUPTIONS.fall, draw(seed, 'happenings.size')), end = start + steps(-ERUPTIONS.halfOverDays * DAY_S * log(1 - draw(seed, 'happenings.lasts')) / log(2));
        const one: Happening = { id, kind: 'eruption', label: `Eruption of index ${Math.floor(index)}`, start, peak: start, end, strength: index, unit: 'VEI', onGround: place, why: 'heat from below leaves through this volcano' };
        if (overlaps(one, span)) found.push(one);
      }
      return { happenings: found, tooMany: [] };
    },
  };
}

export interface FallWorld extends WorldGround { readonly massKg: number }
// source: Brown and others 2002, Nature 420, 294: 3.7 a year on Earth of a kiloton and more, falling as the energy to the 0.90. Elsewhere the same swarm is a PRIOR.
const FALLS = { yearly: 3.7, leastJ: 4.184e12, mostJ: 1e24, fall: 0.9, enterMps: 20300 };
// source: Safronov 1972, a pull gathers 1 + (escape speed / speed from afar)^2 times what its disc alone would meet.
const escape2 = (massKg: number, radiusM: number) => 2 * G * massKg / radiusM, EARTH_ESCAPE2 = 11186 ** 2, AFAR2 = FALLS.enterMps ** 2 - EARTH_ESCAPE2;
export function falls(world: FallWorld): HappeningLaw {
  const gathers = (1 + escape2(world.massKg, world.radiusM) / AFAR2) / (1 + EARTH_ESCAPE2 / AFAR2), yearly = FALLS.yearly * gathers * (world.radiusM / EARTH_M) ** 2, decades = log(FALLS.mostJ / FALLS.leastJ) / TEN;
  const source: Source = { key: `${world.address}/fall`, seed: byName(world.seed, 'stand', 'fall'), ratePerS: yearly * YEARLY, placeOf: anywhere };
  return {
    kind: 'fall', everyS: YEAR_S / yearly,
    between(span: Span): Told {
      const about = tooManyFor([source], seconds(span.to - span.from));
      if (about !== undefined) return { happenings: [], tooMany: [{ kind: 'fall', about, what: 'falls of a kiloton and more' }] };
      const found: Happening[] = [];
      for (const { id, seed, start, place } of drawnBetween([source], span)) {
        const energyJ = FALLS.leastJ * pow(10, steeperBy(0, decades, FALLS.fall, draw(seed, 'happenings.size'))), kilotons = energyJ / FALLS.leastJ;
        if (!span.area || inArea(world.radiusM, place, span.area)) found.push({ id, kind: 'fall', label: `Fall of ${kilotons < 1000 ? `${kilotons.toPrecision(2)} kilotons` : `${(kilotons / 1000).toPrecision(2)} megatons`}`, start, peak: start, end: start, strength: energyJ, unit: 'J', onGround: place, why: 'a stone from space crosses the way of this world' });
      }
      return { happenings: found, tooMany: [] };
    },
  };
}
function anywhere(seed: number): Vector3 | undefined {
  const p = [0, 1, 2].map(k => 2 * draw(seed, 'happenings.place', k) - 1) as Vector3;
  for (let turn = 1; ; turn++) {
    const l = Math.sqrt(p[0] ** 2 + p[1] ** 2 + p[2] ** 2);
    if (l <= 1 && l > 1e-3) return [p[0] / l, p[1] / l, p[2] / l];
    for (let k = 0; k < 3; k++) p[k] = 2 * draw(seed, 'happenings.place', 3 * turn + k) - 1;
  }
}
