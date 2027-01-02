import { expect, it, vi } from 'vitest';
import { cross, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Placer, placing, type NearGround } from '../../../../../src/engine/run/things/place';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';

const kind = { id: 'plant', place: { layers: [{ cellM: 24, reachM: 300 }], items: () => [], steps: () => [] } } as unknown as AnyKind;
const up: Vector3 = [0, 0, 1], back = unit([1, 0, 0]), right = cross(up, back), radiusM = 6.2e6;
const ground: NearGround = { body: 'world', frame: 'world', radiusM, gravity: 9.8, seed: 1, eyeM: [0, 0, radiusM + 2], highM: 0, view: { axes: [right, [0, 0, -1], back], width: 480, height: 300 } };

it('asks for the cells that stand in the picture before all beside and behind it, and hands no view to the maker', () => {
  const asked: { x: number; px: number; screen?: boolean; ground: NearGround }[] = [];
  const jobs = { take: () => [], hopeless: () => false, begin: vi.fn(), retain: vi.fn(), ask: (_s: unknown, _j: string, data: { ground: NearGround; cell: { at: number[]; level: number } }, px: number, _sector?: number, _late?: boolean, screen?: boolean) => {
    asked.push({ x: 2 * (data.cell.at[1]! + 0.5) / 2 ** data.cell.level - 1, px, screen, ground: data.ground });
  } };
  const placer = new Placer(new ItemIndex());
  expect([...placer.wished]).toEqual([]);
  placer.update([kind], [ground], () => ({}), () => jobs as never, placing([kind]), 450);
  const shown = asked.filter(one => one.screen), beside = asked.filter(one => !one.screen);
  expect([...placer.wished]).toEqual([kind]);
  expect(shown.length).toBeGreaterThan(20);
  expect(beside.length).toBeGreaterThan(2 * shown.length);
  expect(Math.max(...beside.map(one => one.px))).toBeLessThan(1);
  expect(Math.max(...shown.map(one => one.x * radiusM))).toBeLessThan(80);
  expect(asked.every(one => one.ground.view === undefined)).toBe(true);
});
