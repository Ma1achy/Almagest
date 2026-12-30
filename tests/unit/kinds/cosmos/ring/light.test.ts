import { expect, it, vi } from 'vitest';
import { OpenWorlds } from '../../../../../src/session/plug/worlds';
import { plugs } from '../../../../../src/session/plug/cards';
import { FrameLight } from '../../../../../src/engine/render/debug-picture/light';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import type { WorldAsk, WorldHost } from '../../../../../src/engine/render/level/open-world';
import type { Cell, WorldLevel } from '../../../../../src/engine/render/level/world';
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

it('is opened by the page when a star stands in the picture, and gives its level to the light view alone', async () => {
  const worlds = new OpenWorlds({}, { plugs: plugs.filter(plug => plug.id === 'ring-light'), host: () => ({ wake: () => {} }) as unknown as WorldHost });
  const request = (system: string) => ({ debug: { system }, pictureBands: new FrameLight().bands }) as unknown as BareRequest;
  const ask = (system: string) => ({ request: request(system) }) as unknown as WorldAsk;
  const star: WorldLevel<Cell> = { here: () => [], size: () => ({ radiusM: 1, distanceM: 1, errorM: 0 }), children: () => [], flat: () => {} };
  worlds.start();
  expect(Object.keys(worlds.levels(ask('interstellar/light')).levels)).toEqual([]);
  const levels: Record<string, WorldLevel<Cell>> = { stars: star };
  worlds.hang(levels);
  levels.stars!.attached!({ address: 'star' }, {} as never);
  await vi.waitFor(() => expect(Object.keys(worlds.levels(ask('interstellar/light')).levels)).toEqual(['ring-light/light']), 30000);
  expect(Object.keys(worlds.levels(ask('bare')).levels)).toEqual([]);
}, 60000);
