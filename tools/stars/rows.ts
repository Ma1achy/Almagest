/** Rows of some stars for draw.py: node rows.mjs OUT. Each: name, distance (radii), field of view that holds it, what the shader gets. */
import fs from 'node:fs';
import { starRows, type StarLook } from '../../src/photometric/body/star';
import { limbDarkening, radiance } from '../../src/photometric/body/scene';
import { steps } from '../../src/universe/clock';

const bands = { channels: [[[.62, 1]], [[.54, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, SUN = 6.957e8, view = (v: readonly number[]) => [v[0]!, v[1]!, v[2]!] as [number, number, number];
// The eye on the x axis looks at the first meridian; the pole points up in the picture.
const axes = [0, 0, 1, 1, 0, 0, 0, 1, 0], day = 86400;
export const STARS_SHOWN: Record<string, { kelvin: number; radius: number; mass: number; dayD: number; seed: number; width: number; hours?: number }> = {
  sun: { kelvin: 5772, radius: 1, mass: 1, dayD: 25, seed: 7, width: 2.3 }, young: { kelvin: 5300, radius: .9, mass: .93, dayD: 1.4, seed: 21, width: 2.3 }, 'red-dwarf': { kelvin: 3200, radius: .22, mass: .2, dayD: 1.1, seed: 5, width: 2.3 },
  giant: { kelvin: 3900, radius: 120, mass: 1.3, dayD: 90, seed: 3, width: 2.3 }, hot: { kelvin: 10000, radius: 2.4, mass: 2.6, dayD: 1, seed: 4, width: 2.3 }, close: { kelvin: 5772, radius: 1, mass: 1, dayD: 25, seed: 7, width: .05 },
};
const [out, hoursArg] = process.argv.slice(2); fs.mkdirSync(out!, { recursive: true }); const list: object[] = [];
for (const [name, s] of Object.entries(STARS_SHOWN)) {
  const look: StarLook = { seed: s.seed, gravity: 274 * s.mass / s.radius ** 2, day: s.dayD * day, axes }, t = steps((Number(hoursArg ?? 0) + 1000) * 3600);
  const rows = starRows({ id: name, position: [0, 0, 0], radiusM: s.radius * SUN, temperatureK: s.kelvin }, look, 0, view, bands, t), n = Array.from({ length: rows.length }, (_, i) => rows[i]!);
  // For a close look: the widest spot, or the middle of the disc.
  const spot = Array.from({ length: n[7]! }, (_, i) => n.slice(24 + 4 * i, 28 + 4 * i)).sort((a, b) => Number(b[0]! > .5) - Number(a[0]! > .5) || b[3]! - a[3]!)[0] ?? [1, 0, 0, 0], u = [0, 1, 2].map(c => limbDarkening(s.kelvin, bands.channels[c]![0]![0])), own = [0, 1, 2].map(c => radiance(s.kelvin, bands.channels[c]![0]![0]));
  fs.writeFileSync(`${out}/${name}.f32`, rows); list.push({ name, width: s.width, spot, limb: u, glow: own.map((x, c) => x / (1 - u[c]! / 3)), spots: n[7], flares: n[11], grain: n[12] });
}
fs.writeFileSync(`${out}/stars.json`, JSON.stringify(list, null, 1));
