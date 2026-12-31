import { expect, it } from 'vitest';
import { coverOf, lightTold, toneOf, toneRatio } from '../../../../../../../src/engine/render/ground/relief';
import { groundSamples } from '../../../../../../../src/kinds/land/planet/land/page/samples';
import { shareOf, type Page } from '../../../../../../../src/kinds/land/planet/land/page/index';
import { soilsSend } from '../../../../../../../src/kinds/land/planet/land/page/tone';
import { landScene, LAND_VIEWS } from '../../../../../../../src/kinds/land/planet/land/views';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { BRIGHT } from '../../../../../../../src/makers/land/planet-sites/made/index';
import { listOf } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';

it('keeps the light and dark of the highlands of the Moon that fifteen parts of a soil round away', () => {
  const world = landScene(LAND_VIEWS.find(view => view.id === 'moon-globe')!).spheres.find(sphere => sphere.id === 'world')!;
  const land = world.land!, tile = { face: 0, level: 2, i: 1, j: 2 }, page = pageOf({ land, radiusM: world.radiusM, ...tile }).page as Page;
  const points = Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => [world.radiusM, n % (SIDE + 1), Math.floor(n / (SIDE + 1))] as [number, number, number]);
  const { relief } = groundSamples(land, world.radiusM, tile, page, points), names = listOf(land), sent = soilsSend(names);
  const cover = coverOf(relief!), tone = toneOf(relief!);
  let roundedOff = 0, tonedOff = 0;
  for (let k = 0; k < cover.length; k++) {
    const parts = new Float64Array(names.length);
    let rest = 1;
    page.names.forEach((index, c) => { const share = shareOf(page, k, c); if (index < names.length) parts[index] = share; rest -= share; });
    page.rest.forEach((weight, index) => { parts[index]! += Math.max(0, rest) * weight; });
    // source: made/page.ts, the albedo of a made world is its shares times BRIGHT
    const true_ = BRIGHT * parts.reduce((sum, share, i) => sum + share * sent[i]!, 0) / parts.reduce((a, b) => a + b, 0);
    const told = lightTold(cover[k]!, sent);
    roundedOff = Math.max(roundedOff, Math.abs(told / true_ - 1));
    tonedOff = Math.max(tonedOff, Math.abs(told * toneRatio(tone[k]!) / true_ - 1));
  }
  expect(roundedOff, 'the fault this mends: the shade of a soil never reached the page').toBeGreaterThan(0.5);
  expect(tonedOff).toBeLessThan(0.02);
});
