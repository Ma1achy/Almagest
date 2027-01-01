import { expect, it } from 'vitest';
import { farAreas } from '../../../../../src/kinds/life/herb/world';
import { coverOf } from '../../../../../src/makers/life/flora/growth/cover';
import { FORMS, made } from '../../../../../src/makers/life/flora/herbs/slots';
import type { PlantId } from '../../../../../src/makers/life/flora/herbs/records';

it.each(['meadow', 'reed', 'daisy', 'poppy', 'lawn'] as const)('a far %s covers as much as its leaves and flowers', (id: PlantId) => {
  let full = 0;
  for (let form = 0; form < FORMS; form++) { const { mesh, paints } = made(id, form, 1); paints.paints.forEach((_, i) => { full += coverOf(mesh, i).areaM2 / FORMS; }); }
  const { leafM2, bloomM2 } = farAreas(id), far = bloomM2 ? 0.625 * leafM2 + 0.375 * bloomM2 : leafM2;
  expect(far / full, 'closed stalks count by the half that is turned to the eye').toBeGreaterThan(0.6);
  expect(far / full).toBeLessThan(1.02);
}, 60_000);
