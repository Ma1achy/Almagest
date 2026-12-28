/** Rows of some stars for draw.py: node rows.mjs OUT. Each: name, distance (radii), field of view that holds it, what the shader gets. */
import fs from 'node:fs';
import { spotsAt } from '../../../src/kinds/cosmos/star/layer.gpu';
import { leaves, starRows } from '../../../src/kinds/cosmos/star/flares';
import type { StarLook } from '../../../src/makers/cosmos/magnetism/star/look';
import { radiance } from '../../../src/core/physics/light/planck';
import { limbDarkening } from '../../../src/engine/simulate/worlds/scene';
import { steps } from '../../../src/universe/time/clock';

const bands = { channels: [[[.62, 1]], [[.54, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, SUN = 6.957e8, view = (v: readonly number[]) => [v[0]!, v[1]!, v[2]!] as [number, number, number];
const axes = [0, 0, 1, 1, 0, 0, 0, 1, 0], day = 86400;
export const STARS_SHOWN: Record<string, { kelvin: number; radius: number; mass: number; dayD: number; seed: number; width: number; stops: number }> = {
  'red dwarf': { kelvin: 3150, radius: .22, mass: .2, dayD: 9, seed: 15, width: 3.1, stops: 1.25 }, 'red giant': { kelvin: 3900, radius: 49, mass: 1, dayD: 90, seed: 5, width: 3.1, stops: 1.3 }, supergiant: { kelvin: 3600, radius: 700, mass: 15, dayD: 90, seed: 21, width: 3.6, stops: 2.4 },
  sun: { kelvin: 5772, radius: 1, mass: 1, dayD: 25, seed: 7, width: 3.1, stops: 1.5 }, 'young star': { kelvin: 4100, radius: .9, mass: .8, dayD: 3, seed: 26, width: 3.1, stops: 2.4 }, spot: { kelvin: 5772, radius: 1, mass: 1, dayD: 25, seed: 7, width: .09, stops: 1.4 },
};
const [out, hoursArg] = process.argv.slice(2); fs.mkdirSync(out!, { recursive: true }); const list: object[] = [];
for (const [name, s] of Object.entries(STARS_SHOWN)) {
  const look: StarLook = { seed: s.seed, gravity: 274 * s.mass / s.radius ** 2, day: s.dayD * day, axes }, t = steps((Number(hoursArg ?? 0) + 1000) * 3600);
  const rows = starRows({ id: name, position: [0, 0, 0], radiusM: s.radius * SUN, temperatureK: s.kelvin }, look, 0, view, bands, t), n = Array.from({ length: rows.length }, (_, i) => rows[i]!);
  const wide = spotsAt(look, s.kelvin, t).spots.filter(p => p.at[0] > .5)[0], spot = wide ? [...wide.at, wide.radius] : [1, 0, 0, 0], u = [0, 1, 2].map(c => limbDarkening(s.kelvin, bands.channels[c]![0]![0]));
  // Light over that of a 6500 K surface: neutral on the screen.
  const own = [0, 1, 2].map(c => leaves(s.kelvin, bands.channels[c]![0]![0]) / radiance(6500, bands.channels[c]![0]![0]));
  fs.writeFileSync(`${out}/${name.replace(' ', '-')}.f32`, rows); list.push({ name, width: s.width === .09 && wide ? 7 * wide.radius : s.width, stops: s.stops, own, spot, limb: u, glow: own.map((x, c) => x / (1 - u[c]! / 3)), spots: n[7], flares: n[11], grain: n[12] });
}
fs.writeFileSync(`${out}/stars.json`, JSON.stringify(list, null, 1));
