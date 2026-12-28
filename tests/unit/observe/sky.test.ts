import { expect, it } from 'vitest';
import { rows } from '../../../tools/measure/observe/checks';

/** What cloud/observe printed for its own checks (b27636171), in the order of the list. */
const WAS = [
  ["Rubin g, magnitude of 1 electron a second", "28.43"],
  ["Rubin g, faintest at 5, 30 s", "24.93"],
  ["Rubin r, magnitude of 1 electron a second", "28.27"],
  ["Rubin r, faintest at 5, 30 s", "24.47"],
  ["Rubin i, magnitude of 1 electron a second", "27.96"],
  ["Rubin i, faintest at 5, 30 s", "24.03"],
  ["INT camera B, magnitude of 1 electron a second", "26.00"],
  ["INT camera V, magnitude of 1 electron a second", "25.70"],
  ["INT camera R, magnitude of 1 electron a second", "25.87"],
  ["Lick example, seconds for ratio 100 at V 15", "1.11"],
  ["Lick example, sky a pixel", "6.26"],
  ["SharpCap, sky a pixel, colour, f/7, Bortle 4.5", "0.46"],
  ["SharpCap, sky a pixel, mono, f/7, Bortle 5", "2.08"],
  ["Clark, sky a green pixel, 300 mm f/2.8", "1.23"],
  ["ZTF g, faintest at 5, 30 s, dark", "21.75"],
  ["ZTF r, faintest at 5, 30 s, dark", "21.45"],
  ["Evryscope g, faintest at 3, 120 s", "16.79"],
  ["50 mm f/2.8, 30 s, faintest \"clearly visible\" (ratio 7), driven", "12.61"],
  ["50 mm f/2.8, 30 s, faintest \"clearly visible\" (ratio 7), still camera", "11.40"],
];
it('gives the numbers the branch gave, against published calculators and measured limits', () => {
  expect(rows.map(r => [r.check, r.ours.toFixed(2)])).toEqual(WAS);
});
