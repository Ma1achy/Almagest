import { expect, it } from 'vitest';
import { parse } from '../../../../src/ui/verbs.mjs';
import { start } from '../../../../tools/cli/session/driver.mjs';

it('opens a design through --scene, reads its place and reopens its saved view on the twin', async () => {
  const visit = await start(parse(['open', '--scene', 'mars-ground', '--on', 'twin', '--arrive', '--within', '90', '--size', '64x48']));
  try {
    const where = await visit.run(parse(['where']));
    expect(where).toMatchObject({ address: 'mars-ground>0/3/0/0/4>world', body: 'world' });
    const frames = await visit.run(parse(['physics', 'frames']));
    const system = frames.frames.find(frame => frame.parent === 'mars-ground');
    expect(system?.id).toMatch(/^mars-ground>/);
    const link = await visit.run(parse(['changes', 'link']));
    // source: session/flight/shots.json, another place of the same universe
    await visit.run(parse(['go', 'mars-orbit', '--arrive', '--within', '90']));
    const value = await visit.run(parse(['changes', 'open', link.link]));
    expect(value).toBeDefined();
    expect(await visit.run(parse(['where']))).toMatchObject({ address: 'mars-ground>0/3/0/0/4>world', body: 'world' });
  } finally {
    await visit.close();
  }
}, 240_000);
