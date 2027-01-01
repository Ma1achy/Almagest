import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { legsOf } from '../../../../../src/makers/built/made/core';
import { FLOWN, bodyPose, type Flown } from '../../../../../src/makers/built/made/flights/pose';

const FILE = new URL('../../../../../src/makers/built/made/flights/legs.json', import.meta.url);
const RECORDS = { 'winged-carrier': 'carriers/winged-carrier', 'three-to-the-moon': 'orbital/three-to-the-moon' } as const, UNTIL_S = 3000;
const recordOf = (path: string) => JSON.parse(readFileSync(new URL(`../../../../../src/makers/built/made/records/craft/${path}.json`, import.meta.url), 'utf8')) as {
  measured: { flight: { bodies: { name: string; at: number[] }[] } } };
const short = (x: number, places: number) => Number(x.toFixed(places));

function written(): string {
  const rows = Object.entries(RECORDS).map(([id, path]) => {
    const { bodies } = recordOf(path).measured.flight, { radiusM, gravityM3S2, turnMS, legs } = legsOf(id, UNTIL_S);
    const head = { radiusM, gravityM3S2, turnMS, centres: Object.fromEntries(bodies.map(b => [b.name, b.at])) };
    const all = legs.map(leg => `   {"bodies": ${JSON.stringify(bodies.filter((_, i) => leg.bodies >> i & 1).map(b => b.name))}, "down": ${leg.down}, "knots": [\n${
      leg.knots.map(k => `    ${JSON.stringify([short(k.t, 6), ...k.at.map(x => short(x, 3)), ...k.go.map(x => short(x, 5)), ...k.turned.map(x => short(x, 7))])}`).join(',\n')}]}`);
    return ` ${JSON.stringify(id)}: {${JSON.stringify(head).slice(1, -1)}, "legs": [\n${all.join(',\n')}]}`;
  });
  return `{\n${rows.join(',\n')}\n}\n`;
}
if (process.env.FLIGHT_LEGS) writeFileSync(FILE, written());

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((x, i) => x - b[i]!));

it('keeps the legs of every flight as its sums give them', () => { expect(readFileSync(FILE, 'utf8')).toBe(written()); });

it('moves every body without a jump, also where it parts, comes down or goes on in its orbit', () => {
  for (const [id, flight] of Object.entries(FLOWN)) for (const body of Object.keys(flight.centres)) {
    const edges = flight.legs.filter(leg => leg.bodies.includes(body)).flatMap(leg => [leg.knots[0]![0]!, leg.knots.at(-1)![0]!]).filter(t => t > 0);
    for (const t of edges) {
      const [a, b] = [bodyPose(flight, body, t - 1e-4), bodyPose(flight, body, t + 1e-4)];
      expect(distance(a.atM, b.atM), `${id} ${body} ${t}`).toBeLessThan(1.7);
    }
  }
});

it('gives the same place for the same time, asked forwards or back', () => {
  const flight = FLOWN['winged-carrier']!, times = [0, 60, 125, 126.5, 300, 540, 2999, 3500, 7000];
  const forwards = times.map(t => bodyPose(flight, 'booster-left', t)), back = [...times].reverse().map(t => bodyPose(flight, 'booster-left', t)).reverse();
  expect(back).toEqual(forwards);
});

it('parts the two boosters from the tank and from each other, and leaves them on the sea', () => {
  const flight = FLOWN['winged-carrier'] as Flown, apart = (a: string, b: string, t: number) => distance(bodyPose(flight, a, t).atM, bodyPose(flight, b, t).atM);
  const joined = apart('booster-left', 'tank', 100);
  expect(apart('booster-left', 'tank', 124.9)).toBeCloseTo(joined, 1);
  expect(apart('booster-left', 'tank', 128)).toBeGreaterThan(joined + 20);
  expect(apart('booster-left', 'booster-right', 128)).toBeGreaterThan(apart('booster-left', 'booster-right', 100) + 5);
  expect(Math.hypot(...bodyPose(flight, 'booster-left', 5000).atM) - flight.radiusM).toBeLessThan(40);
});
