import { expect, it } from 'vitest';
import { LEAST_DEPTH } from '../../../src/universe/catalogue/found';
import { KNOTS } from '../../../src/universe/interface';
import { UnfoundLight, type SearchProgress } from '../../../src/universe/catalogue/unfound';

const WAVES = [.65, .55, .45], AREA = 1e6;
/** A sky whose galaxies fainter than m give ever less light. */
const made = () => { const asked: number[] = []; return { asked, sky: new UnfoundLight(m => { asked.push(m); return Promise.resolve(new Float32Array(8 * KNOTS.length).fill(1e7 * 10 ** (-.1 * (m - 11)))); }, () => {}) }; };
const settle = async (sky: UnfoundLight, p: SearchProgress) => { for (let i = 0; i < 80; i++) { sky.follow(p, .05); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); } return sky.light(WAVES).nmgyPerArcsec2; };

it('holds all the light from the first picture, whatever has been listed', async () => {
  const at = async (knownMagnitude: number) => settle(made().sky, { knownMagnitude, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: 0 }), none = await at(-Infinity), some = await at(14), all = await at(16);
  for (const c of [0, 1, 2]) { expect(none[c]).toBeGreaterThan(some[c]!); expect(some[c]).toBeGreaterThan(all[c]!); expect(all[c]).toBeGreaterThan(0); }
});
it('gives back as much light as the galaxies bring that come up, evenly', async () => {
  const { sky } = made(), first = await settle(sky, { knownMagnitude: 14, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: AREA }), last = await settle(made().sky, { knownMagnitude: 16, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: AREA }), gap = first[0]! - last[0]!;
  const share = (rgb: number[]) => (rgb[0]! - last[0]!) / gap, brought = async (f: number) => share(await settle(sky, { knownMagnitude: 14, goalMagnitude: 16, foundNmgy: f, searchedArcsec2: AREA }));
  let before = 1, found = 0; for (; before > 1e-3 && found < 1e12; found = found ? found * 1.5 : 1e-6) { const now = await brought(found); expect(now).toBeLessThanOrEqual(before + 1e-3); before = now; }
  expect(before).toBeLessThanOrEqual(1e-3); expect(await brought(found * 10)).toBeGreaterThanOrEqual(0);
  const { sky: slow } = made(); await settle(slow, { knownMagnitude: 14, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: AREA }); slow.follow({ knownMagnitude: 16, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: AREA }, .016);
  expect(share(slow.light(WAVES).nmgyPerArcsec2)).toBeGreaterThan(.9);
});
it('hands the light over without a step when the search ends, and has none left after it', async () => {
  const { sky } = made(), searching = { knownMagnitude: 14, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: AREA }, ended = { ...searching, knownMagnitude: 16 };
  let before = (await settle(sky, searching))[0]!; const start = before, rest = (await settle(made().sky, ended))[0]!;
  for (let frame = 0; frame < 300; frame++) { sky.follow(ended, 1 / 60); const now = sky.light(WAVES).nmgyPerArcsec2[0]!; expect(now).toBeLessThanOrEqual(before); expect(before - now).toBeLessThan(.05 * (start - rest)); before = now; }
  expect(before / rest).toBeCloseTo(1, 4);
});
it('asks once for each depth, and one at a time', async () => {
  const { sky, asked } = made(); await settle(sky, { knownMagnitude: 14.1, goalMagnitude: 16.1, foundNmgy: 0, searchedArcsec2: 0 }); await settle(sky, { knownMagnitude: 14, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: 0 });
  expect(asked).toEqual([16, 14]); await settle(sky, { knownMagnitude: -Infinity, goalMagnitude: 16, foundNmgy: 0, searchedArcsec2: 0 }); expect(asked).toEqual([16, 14, LEAST_DEPTH]);
});
