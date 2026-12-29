import { expect, it } from 'vitest';
import { client } from './almagest-mcp-client.mjs';

it('takes a fresh agent through the engine by the protocol alone', async () => {
  const agent = await client();
  const call = async (name, args) => {
    const answer = await agent.tool(name, args);
    expect(answer.ok, JSON.stringify(args) + ' ' + answer.error).toBe(true);
    // A large answer comes as a file, read in parts.
    if (!answer.data?.artifact || answer.data.artifact.format !== 'json') return answer;
    const parts = [];
    for (let offset = 0; offset !== null;) {
      const part = await agent.tool('read', { file: answer.data.artifact.file, offset });
      parts.push(Buffer.from(part.data.base64, 'base64'));
      offset = part.data.next;
    }
    return { ...answer, data: JSON.parse(Buffer.concat(parts)) };
  };
  const run = async words => { const [verb, ...args] = words.split(' '); return call('do', { verb, args }); };
  try {
    await call('open', { bare: true, on: 'twin' });
    const star = (await run('go star')).data;
    expect((await run('gen steps system:here')).data.steps.length).toBeGreaterThan(1);
    const bodies = (await run('near')).data.map(b => b.id);
    expect(bodies).toEqual(star.bodies);
    await run('go ' + bodies.at(-1));

    const held = (await run('stop')).data;
    expect(held.passes.map(p => p.name)).toContain('choose');
    const name = held.passes.find(p => p.name.startsWith('make ') && p.rows.Marks).name;
    await run('step pass ' + name);
    const rows = (await run('buffer read Marks --rows 0:2')).data;
    expect(rows.type).toBe('Mark');
    expect(rows.rows[0].point.high).toHaveLength(3);
    const list = (await run('buffer list')).data;
    expect(list.find(b => b.name === 'Marks').faults).toBe(0);
    await run('step frame');
    // The look wrote nothing and changed nothing.
    expect((await run('buffer list')).data.find(b => b.name === 'Marks').changedSinceLastFrame.rows).toBe(0);
    await run('run');

    const patch = 'ground:3/B6/0/5/8/8';
    const chain = (await run('gen steps ' + patch)).data.steps.map(s => s.name);
    const plates = chain.indexOf('plates');
    expect(plates).toBeGreaterThan(0);
    for (const i of [plates, plates + 1, plates + 2]) {
      const answer = await run(`gen steps ${patch} ${i}`);
      expect(answer.content.some(c => c.type === 'image')).toBe(true);
    }
    const changed = await run(`gen again ${patch} --change water=0.2`);
    expect(changed.data.same).toBe(false);
    expect(changed.data.parting.step).toBe('surface of the body');
    expect((await run(`gen twice system:42`)).data.same).toBe(true);
    const missing = (await run(`gen why ${patch} oak`)).data;
    expect(missing.least).toBe('warmth');

    await run('go galaxy');
    expect((await run('where')).data.body).toBeNull();
    await call('close', {});
  } finally { await agent.close(); }
}, 300_000);
