import { addressRow, NOW, openCatalogue, placeOf } from '../../src/universe/catalogue';
import { between, keyOf, readEntries } from '../../src/universe/sky';
import { COSMOS } from '../../src/universe/census/cosmos';
import { SUN } from '../../src/universe/light';
import { HOME } from '../../src/universe/home';
import type { Vec3 } from '../../src/universe/interface';

const radiiMpc = [1, 3, 10, 30, 100], limits = [-21, -18];
// source: tools/objects/universe/plots.py and check_people.py, Blanton et al. (2003), r.
const { h } = COSMOS;
function density(limit: number) {
  let n = 0;
  for (let m = -30 + .0005; m < limit; m += .001) {
    const x = 10 ** (-.4 * (m - (-20.44 + 5 * Math.log10(h) - .22)));
    n += .001 * .4 * Math.LN10 * .0149 * h ** 3 * x ** -.05 * Math.exp(-x);
  }
  return n;
}
console.log('Blanton', radiiMpc.map(r => limits.map(m => 4 * Math.PI * r ** 3 / 3 * density(m))));
for (const seed of [1, 2, 3]) {
  const sky = openCatalogue({ seed, fieldRoom: 140e6, hostRoom: 96e6 });
  const origin = placeOf([160, 160, 160].map(v => v + (seed - 1) * 64) as Vec3);
  const host = seed === 1 ? HOME : await sky.pick({ logStars: [10.3, 11], satellite: false, kinds: ['spiral', 'barred spiral'] }, origin);
  const from = sky.recordNow(host, NOW.etaNow).place, counts = radiiMpc.map(() => limits.map(() => 0));
  // source: tools/objects/universe/satellites.ts, SAGA stellar mass and projected distance cuts.
  const members = sky.around(from, 1, NOW, 4e9);
  const satellites = readEntries(members, from).filter(s => s.satellite && s.key.startsWith(keyOf(host) + '/') &&
    Math.hypot(s.at[0], s.at[1]) < .3 && sky.recordNow(addressRow(members, s.row), NOW.etaNow).galaxy.stars > 10 ** 7.5).length;
  for (const e of sky.stream({ ...NOW, apex: from, axis: [0,0,1], cosHalf: -1, chi: [0, 100], cut: { magnitude: 17 } })) {
    for (const s of readEntries(e, from, Infinity)) {
      if (s.key === keyOf(host)) continue;
      const d = Math.hypot(...s.at), m = SUN - 2.5 * Math.log10(s.light[4]!);
      radiiMpc.forEach((r, i) => { if (d <= r) limits.forEach((limit, j) => { if (m < limit) counts[i]![j]!++; }); });
    }
  }
  console.log(seed, keyOf(host), between(NOW.origin, from), counts, satellites, sky.cost());
}
