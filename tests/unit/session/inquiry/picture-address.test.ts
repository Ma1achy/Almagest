import { expect, it, vi } from 'vitest';

const loads = vi.hoisted(() => ({ design: vi.fn(), kinds: vi.fn() }));
vi.mock('../../../../src/session/worlds/design/index', async original => { loads.design(); return original(); });
vi.mock('../../../../src/kinds/shared/registry/world', () => {
  loads.kinds();
  return { sourceOfKind: () => 'src/kinds/life/tree/world.ts' };
});

it('reads the address of a catalogue mark and a design without opening the design makers', async () => {
  const { pictureAddress } = await import('../../../../src/session/inquiry/picture-address');
  const scenes = new Map();
  const catalogue = '10/273/448/247/0>11/0/0/0/39>A1';
  const design = 'mars-ground>0/3/0/0/4>world';
  expect(pictureAddress(catalogue, scenes)).toBe(catalogue);
  expect(pictureAddress(design + '>ground 1/2/3/0', scenes, 'rock')).toBe(design + '>ground 1/2/3/0>thing rock');
  expect(pictureAddress('mars-ground>0/3/0/0/5>world', scenes)).toBeUndefined();
  expect(pictureAddress('constructor', scenes)).toBeUndefined();
  expect(loads.design).not.toHaveBeenCalled();
});

it('reads the law of a star mark before opening the registry for named things', async () => {
  const { lawsOf } = await import('../../../../src/session/inquiry/laws');
  expect(await lawsOf('stars')).toEqual([expect.objectContaining({ at: expect.stringMatching(/star-life\/level\.ts:[1-9]\d*$/) })]);
  expect(loads.kinds).not.toHaveBeenCalled();
  expect(await lawsOf('things', 'tree')).toContainEqual({ decides: 'record, size and growth', at: 'src/kinds/life/tree/world.ts' });
  expect(loads.kinds).toHaveBeenCalledTimes(1);
});
