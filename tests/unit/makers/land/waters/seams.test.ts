import { expect, it } from 'vitest';
import { add, cross, dot, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { seaCore } from '../../../../../src/makers/land/sea/core';
import { shoreBeat } from '../../../../../src/makers/land/waters/shore/beat';
import { shoreFrame, shoreLevel, shoreLine, shoreNodes, SHORE_HALF_M, SHORE_NODES } from '../../../../../src/makers/land/waters/shore/frame';
import { solveShore, type ShoreMap } from '../../../../../src/makers/land/waters/shore/solve';
import { steps } from '../../../../../src/universe/time/clock';

const RADIUS_M = 6.371e6, GRAVITY = 9.8, level = shoreLevel(RADIUS_M), side = 2 ** level, NOW = steps(1100), FLOATS = 32;
// source: coast/map.rs at, when a crest comes (s) and how high the second of the four sizes of wave stands (m)
const TIME = 0, HIGH = 7;
// source: near.wgsl shore_place, nearer to its rim than this a square has no share in the water
const SHARED = 0.92;
const tileAt = (i: number, j: number) => ({ face: 0, level, i: side / 2 + 3 + i, j: side / 2 + 5 + j });

function square(i: number, j: number, slope: number, heightM: number, periodS: number, aslantDeg: number) {
  const first = shoreFrame(tileAt(0, 0), RADIUS_M, () => 0), bed = (way: Vector3) => Math.max(-60, Math.min(40, -slope * (RADIUS_M * dot(way, first.out) + 100)));
  const frame = shoreFrame(tileAt(i, j), RADIUS_M, bed), east = unit([-frame.middle[1], frame.middle[0], 0]), north = cross(frame.middle, east), line = shoreLine(frame, RADIUS_M);
  const directionRad = Math.atan2(-dot(frame.out, north), -dot(frame.out, east)) + aslantDeg * Math.PI / 180;
  return { bed, map: solveShore(frame, RADIUS_M, { heightM, periodS, directionRad, windMS: 0, windRad: 0 }, Float32Array.from([...shoreNodes(frame, RADIUS_M)], bed), new Float32Array(SHORE_NODES ** 2), line, Float32Array.from(line.ways, bed), 0, GRAVITY) };
}

function read({ frame, rows }: ShoreMap, way: Vector3, lane: number): number | undefined {
  const off = scale(sub(way, frame.middle), RADIUS_M / SHORE_HALF_M), at = [dot(off, frame.out), dot(off, frame.along)];
  if (at.some(x => Math.abs(x) > SHARED)) return undefined;
  const [x, y] = at.map(a => (a + 1) / 2 * SHORE_NODES - 0.5) as [number, number], i = Math.floor(x), j = Math.floor(y), node = (a: number, b: number) => rows[FLOATS * ((j + b) * SHORE_NODES + i + a) + lane]!;
  return (node(0, 0) * (1 - x + i) + node(1, 0) * (x - i)) * (1 - y + j) + (node(0, 1) * (1 - x + i) + node(1, 1) * (x - i)) * (y - j);
}

// source: OURS, how far apart in time and height a wave stands in two squares where both have a share in the water
function apart(a: ReturnType<typeof square>, b: ReturnType<typeof square>) {
  const [beatA, beatB] = [shoreBeat(a.map, NOW), shoreBeat(b.map, NOW)], { frame, periodS } = a.map;
  let lateS = 0, offM = 0, places = 0;
  for (let x = -0.9; x <= 0.9; x += 0.05) for (let y = -0.9; y <= 0.9; y += 0.05) {
    const way = unit(add(frame.middle, add(scale(frame.out, x * SHORE_HALF_M / RADIUS_M), scale(frame.along, y * SHORE_HALF_M / RADIUS_M)))), [timeA, timeB, highA, highB] = [read(a.map, way, TIME), read(b.map, way, TIME), read(a.map, way, HIGH), read(b.map, way, HIGH)];
    if (timeA === undefined || timeB === undefined || a.bed(way) > -0.5) continue;
    const late = (beatA.wave + beatA.share - beatB.wave - beatB.share) * periodS - timeA + timeB;
    places++;
    lateS = Math.max(lateS, Math.abs(late - Math.round(late / periodS) * periodS));
    offM = Math.max(offM, Math.abs(highA! - highB!));
  }
  return { places, late: lateS / periodS, off: offM / a.map.heightM };
}

it.each([0, 20, 40])('brings each wave from one square of shore to the next at one time and one height, %i degrees aslant', async aslantDeg => {
  await seaCore.soon();
  for (const slope of [0.03, 0.05, 0.1]) for (const [heightM, periodS] of [[1.1, 9], [3.6, 14]] as const) {
    const here = square(0, 0, slope, heightM, periodS, aslantDeg);
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1]] as const) {
      const seam = apart(here, square(i, j, slope, heightM, periodS, aslantDeg));
      const where = `slope ${slope}, sea ${heightM} m, square ${i}, ${j}`;
      // source: OURS, a tenth of a period and a quarter of the sea's height, within which two waves pass into one another as one
      expect.soft(seam.late, where + ', late').toBeLessThan(0.1);
      expect.soft(seam.off, where + ', height').toBeLessThan(0.25);
    }
  }
}, 300_000);
