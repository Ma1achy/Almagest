import { expect, it } from 'vitest';
import { packLightScene, PRIM_KIND } from '../../../../../src/engine/render/picture/pack';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import { visit } from './ringed';

it('finds a ringed world by address and lays its ring in the light picture, shadows both ways', async () => {
  const v = await visit(64), { light, view, faults } = await v.settle();
  expect(faults).toEqual([]);
  expect(light.rings.map(r => r.address)).toEqual([expect.stringMatching(/\/ring\/0$/)]);
  const shaded = light.points.filter(p => p.ringShade !== undefined);
  expect(shaded).toHaveLength(1);
  expect(light.rings[0]!.address.startsWith(shaded[0]!.address)).toBe(true);
  const [ring] = light.rings, { sheet } = ring!;
  expect(sheet.looks).toHaveLength(sheet.rungs.held * 2 * sheet.across * 8);
  expect(sheet.means).toHaveLength(2 * sheet.across * 8);
  expect(sheet.looks.every(Number.isFinite)).toBe(true);
  expect(Math.min(...sheet.means.filter((_, i) => i % 8 === 4))).toBeLessThan(.5);
  const packed = packLightScene(light, view, 1 << 27);
  expect(packed.ok && [...packed.value.tileData].some(entry => entry >>> 28 === PRIM_KIND.ring)).toBe(true);
  expect(() => traceReference(light, view)).toThrow('rings');
}, 120000);
