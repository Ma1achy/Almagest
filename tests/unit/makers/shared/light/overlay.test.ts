import { assert, expect, it } from 'vitest';
import { NONE } from '../../../../../src/universe/common';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import type { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { WHOLE_UNIVERSE } from '../../../../../src/universe/address/place-key';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugs } from '../../../../../src/session/plug/cards';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';

it('draws only the requested report, including faults, and releases the reading on exit', async () => {
  const plug = plugs.find(p => p.id === 'light')!;
  expect(plug.views?.map(view => view.id)).toEqual(['spectrum', 'sources', 'glow-sources']);
  assert.isDefined(plug.world);
  const universe = { seed: 42, how: NONE };
  const take = facesFor([plug], universe)(plug);
  let wake: () => void;
  const world = await plug.world.open({ ...universe, take, cause: () => 0, wake: () => wake() });
  const rows: string[] = [];
  const scene = { triangle() {}, textWidth: (s: string) => s.length * 6,
    text: (_: number, __: unknown, line: string) => rows.push(line) } as unknown as FlatScene;
  const read = async (view: string, address: string) => {
    const request = { address, time: 0n, camera: { width: 1024, height: 768 }, debug: { system: 'light/' + view } } as BareRequest;
    const done = new Promise<void>(resolve => { wake = resolve; });
    world.begin!(request);
    world.drawView!(scene, view, request);
    expect(world.late).toHaveLength(1);
    expect(world.about!(address)).toBeUndefined();
    await done;
    expect(world.news!(request)).toBe(true);
    rows.length = 0;
    world.begin!(request);
    world.drawView!(scene, view, request);
    expect(world.late).toEqual([]);
    expect(world.news!(request)).toBe(false);
  };
  await read('spectrum', WHOLE_UNIVERSE);
  for (const band of TWELVE_BANDS) expect(rows.some(row => row.includes(band.label))).toBe(true);
  expect(world.about!(WHOLE_UNIVERSE)).toMatchObject({ bands: expect.any(Array), momentTicks: '0' });
  await read('sources', '10/14/-56/9/0');
  expect(rows.join(' ')).toMatch(/not in yet.*ages/i);
  expect(rows.join(' ')).not.toContain('Microwave');
  world.begin!({ debug: {} } as BareRequest);
  expect(world.faults).toEqual([]);
  expect(plug.doctor?.({ ...universe, address: null, moment: 0n })).toMatchObject({ state: 'late' });
});
