import { expect, it } from 'vitest';
import { designNamed } from '../../../../src/session/worlds/design';
import { builtDesignNames } from '../../../../src/session/worlds/design/ground';
import { WORK_LIST } from '../../../../src/session/worlds/works-stage';
import { flightTarget } from '../../../../src/session/flight/address';
import { NONE } from '../../../../src/universe/common';
import { broken } from '../../../../src/core/result';

it('opens every town, building, station and craft by its name and its address', async () => {
  const take: Parameters<typeof flightTarget>[0] = face => broken('A design opens without the face ' + face);
  const paths = new Set<string>();
  expect(builtDesignNames).toEqual(expect.arrayContaining(['work-t-lane', 'work-b-abbey-100', 'made-dock', 'made-station']));
  for (const name of builtDesignNames) {
    const design = designNamed(name)!, opened = await flightTarget(take, { seed: 3, how: NONE }, { address: name, moment: 0n });
    expect(opened, name).toMatchObject({ ok: true, value: { address: design.address, body: 'world' } });
    expect(design.scene.look, name).toBeDefined();
    paths.add(design.address);
  }
  expect(paths.size).toBe(builtDesignNames.length);
});

it('puts each work on ground of its own maker', () => {
  for (const [view] of WORK_LIST) expect(designNamed('work-' + view)!.scene.spheres.find(s => s.id === 'world')!.land!.place!.maker).toBe(view);
});
