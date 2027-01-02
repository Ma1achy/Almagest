import { expect, it } from 'vitest';
import { client } from './mcp-client.mjs';

it('takes a fresh agent through the engine by the protocol alone', async () => {
  const agent = await client();
  const call = async (name, args) => {
    const answer = await agent.tool(name, args);
    expect(answer.ok, JSON.stringify(args) + ' ' + answer.error).toBe(true);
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
    // source: app/destination.ts, a visit without a seed flies home to Earth, and this one begins out in its galaxy
    await call('open', { on: 'twin', seed: '1' });
    const eye = async () => (await run('where')).data;
    const move = async (words, withinS) => {
      const [verb, ...args] = words.split(' ');
      const answer = await agent.tool('do', { verb, args: [...args, '--within', String(withinS)] });
      expect(answer.ok || /Still late/.test(answer.error), words + ': ' + answer.error).toBe(true);
    };
    const before = await eye();
    await move('turn 40 -10', 5);
    expect((await eye()).lookDirection).not.toEqual(before.lookDirection);
    for (const words of ['look', 'texture read colour']) {
      const no = await agent.tool(words === 'look' ? 'look' : 'do', words === 'look' ? {} : { verb: 'texture', args: ['read', 'colour'] });
      expect(no.ok, words).toBe(false);
    }
    await move('go star', 60);
    const star = (await eye()).star;
    const number = star.number;
    expect(number).toMatch(/^UnS /);
    expect((await run('gen steps system:here')).data.steps.length).toBeGreaterThan(1);
    const bodies = (await run('near')).data.map(b => b.id);
    await move('go ' + bodies.at(-1), 60);
    expect((await eye()).body).toBe(bodies.at(-1));

    await move('view star-marks', 5);
    expect((await run('view')).data.view).toBe('star-marks');
    const held = (await run('stop --within 5')).data;
    expect(held).toMatchObject({ held: true });
    expect(held).toHaveProperty('late');
    expect(held.passes.map(p => p.name)).toContain('choose');
    const made = held.passes.find(p => p.name.startsWith('make ') && p.rows?.Marks);
    expect(made, held.notIn ?? 'a pass that writes star marks').toBeDefined();
    const { name, rows: { Marks: [first, end] } } = made;
    expect(end).toBeGreaterThan(first);
    expect((await run('step pass ' + name)).data.pass).toEqual(made);
    const rows = (await run(`buffer read Marks --rows ${first}:${Math.min(first + 2, end)}`)).data;
    expect(rows).toMatchObject({ type: 'Mark', after: name, count: end, first });
    expect(rows.rows[0].point.high).toHaveLength(3);
    const list = (await run('buffer list')).data;
    expect(list.find(b => b.name === 'Marks').faults).toBe(0);
    await run('step frame');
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
    const reasons = (await run(`gen why ${patch}`)).data;
    const candidates = [...reasons.trees, ...reasons.plants];
    const ranked = candidates.find(reason => reason.all > 0 && reason.all < 1);
    expect(ranked, 'a species limited by the generated conditions').toBeDefined();
    const reason = (await run(`gen why ${patch} ${ranked.name}`)).data;
    expect(reason).toMatchObject({ ...ranked, address: patch, species: ranked.name });
    const shares = Object.values(reason.needs);
    expect(reason.needs[reason.least]).toBe(Math.min(...shares));
    expect(reason.all).toBeCloseTo(shares.reduce((product, share) => product * share, 1), 12);

    await move('go galaxy', 60);
    expect((await eye()).body).toBeNull();
    await move('go ' + number, 60);
    expect((await eye()).star.seed).toBe(star.seed);
    await call('close', {});
  } finally { await agent.close(); }
}, 900_000);
