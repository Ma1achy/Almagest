import { expect, it } from 'vitest';
import { agent, opens } from './twin.mjs';

it('settles at a star and at the galaxy while the far web goes on coming', async () => {
  await opens();
  for (const place of ['star', 'galaxy']) {
    const went = await agent.tool('do', { verb: 'go', args: [place, '--within', '150'] });
    expect(went.ok, went.error).toBe(true);
    const { data } = await agent.tool('do', { verb: 'state', args: [] });
    expect(data.late).toBe(0);
    expect(data.coming).toBeGreaterThan(1000);
    expect((await agent.tool('do', { verb: 'frame', args: [] })).data).toMatchObject({ late: 0, coming: data.coming });
  }
  expect((await agent.tool('close')).ok).toBe(true);
}, 420_000);
