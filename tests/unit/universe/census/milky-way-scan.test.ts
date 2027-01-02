import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { MILKY_WAY_WISH } from '../../../../src/universe/census/analogue';
import { coldGasShare } from '../../../../src/universe/census/gas';
import { matchesGalaxy } from '../../../../src/universe/catalogue/search';
import { HOME } from '../../../../src/universe/address/home';
import { NOW, mpcOf, openCatalogue } from '../../../../src/universe/catalogue';
import { addressRow, keyOf } from '../../../../src/universe/rows';
import { valueOf } from '../../names/value';

it('finds ten Milky Way analogues around home in the seed 1 web', { timeout: 120_000 }, () => {
  const sky = openCatalogue({ seed: 1 });
  const { place } = valueOf(sky.recordNow(HOME, NOW.etaNow));
  const originMpc = mpcOf(place);
  const radiusMpc = 80;
  const candidates = sky.around(place, radiusMpc, NOW, 4e10 / sky.law.baryonShare);
  const matches = [];
  for (let i = 0; i < candidates.count; i++) {
    const address = addressRow(candidates, i);
    const { galaxy, place: at } = valueOf(sky.recordNow(address, NOW.etaNow));
    if (!matchesGalaxy(MILKY_WAY_WISH, galaxy)) continue;
    const distanceMpc = Math.hypot(...mpcOf(at).map((x, axis) => x - originMpc[axis]!));
    matches.push({ address: keyOf(address), galaxy, distanceMpc });
  }
  matches.sort((a, b) => b.galaxy.arms - a.galaxy.arms || a.distanceMpc - b.distanceMpc);
  const ten = matches.slice(0, 10).sort((a, b) => a.distanceMpc - b.distanceMpc);
  expect(ten).toHaveLength(10);
  const output = process.env.MILKY_WAY_SCAN_OUT;
  if (output) writeFileSync(output, [
    '# Milky Way analogues near home',
    '',
    `Seed 1, present date (z = 0), within ${radiusMpc} comoving Mpc of ${keyOf(HOME)}. Census barred spirals with 40–70 billion solar masses in stars, 1–3 solar masses formed per year, bulge share 0.1–0.3 and no active merger (catalogue disturbance ≤ 0.5). Four arms take priority, then two. The selected rows are ordered by distance.`,
    '',
    '| Address | Distance (Mpc) | Stars (solar masses) | Formation (solar masses/year) | Bulge share | Arms | Pitch (degrees) | Bar strength | Bar length (kpc) | Cold gas (solar masses) | Cold gas share |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...ten.map(({ address, galaxy: g, distanceMpc }) => {
      const gas = g.hi + g.h2;
      return `| ${address} | ${distanceMpc.toFixed(3)} | ${g.stars.toExponential(4)} | ${g.sfr.toFixed(3)} | ${g.bulge.toFixed(3)} | ${g.arms} | ${g.pitch.toFixed(2)} | ${g.bar.toFixed(3)} | ${g.barLength.toFixed(3)} | ${gas.toExponential(4)} | ${coldGasShare(g.stars, gas).toFixed(3)} |`;
    }),
    '',
  ].join('\n'));
});
