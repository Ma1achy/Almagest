import { expect, it } from 'vitest';
import { agent, opens } from './twin.mjs';

it('settles at a star and at the galaxy while the far web goes on coming', async () => {
  // source: app/destination.ts, a visit without a seed flies home to Earth, and this one begins out in its galaxy
  await opens({ seed: '1' });
  for (const place of ['star', 'galaxy']) {
    const went = await agent.tool('do', { verb: 'go', args: [place, '--within', '150'] });
    if (!went.ok) console.log(((await agent.tool('do', { verb: 'timeline', args: [] })).data?.lines ?? ['No timeline']).join('\n'));
    expect(went.ok, went.error).toBe(true);
    const { data } = await agent.tool('do', { verb: 'state', args: [] });
    expect(data.late).toBe(0);
    expect(data.coming).toBeGreaterThan(1000);
    expect((await agent.tool('do', { verb: 'frame', args: [] })).data).toMatchObject({ late: 0, coming: data.coming });
  }
  expect((await agent.tool('close')).ok).toBe(true);
});
