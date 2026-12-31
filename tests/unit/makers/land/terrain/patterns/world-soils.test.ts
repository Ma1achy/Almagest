import { expect, it } from 'vitest';
import { LANDS } from '../../../../../../src/makers/land/terrain/patterns/scenes';
import { mixed } from '../../../../../../src/makers/land/terrain/patterns/light';
import { landKind } from '../../../../../../src/makers/land/terrain/patterns/place';
import type { Mixture } from '../../../../../../src/core/physics/matter/substances/tables/mixtures';

it.each(Object.keys(LANDS).filter(name => name.startsWith('w-')))('%s lists the soils that its old picture was painted with', name => {
  const place = landKind('kind-' + name), { cam } = place.land;
  const soils = place.soils!, ends = soils.names.map(soil => mixed(soil as Mixture));
  const out = { sent: new Float64Array(3), rough: 0, soil: false };
  const farM = cam.up / Math.tan(Math.max(-cam.pitch, 4) * Math.PI / 180), side = 40, wideM = 2 * farM;
  let off = 0, all = 0;
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
    const x = cam.x + (i / side - 0.5) * wideM, y = cam.y + (j / side + 0.2) * wideM, fp = cam.up / 400;
    const heightM = soils.exposed!(x, y, fp), shares = [...soils.sample() as Float64Array];
    place.paint(x, y, heightM, 0, fp, out);
    for (let c = 0; c < 3; c++) {
      const sent = shares.reduce((sum, share, k) => sum + share * (ends[k]?.[c] ?? 0), 0);
      off += Math.abs(sent - out.sent[c]!);
      all += out.sent[c]!;
    }
  }
  expect(off / all).toBeLessThan(0.2);
});
