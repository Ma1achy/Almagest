import { expect, it } from 'vitest';
import { client } from './mcp-client.mjs';

// source: OURS, seed 1, a sunlike star of the home galaxy whose first planet has an ocean
const STAR = 'UnS 4P6B EHH4-KV-A1-Y';

it('finds a world, asks about its sea, compares a season, edits and undoes a hill, and replays a flight to the same bits', { timeout: 900_000 }, async () => {
  const agent = await client();
  const full = async answer => {
    const file = answer.data?.artifact;
    if (file?.format !== 'json') return answer.data;
    const parts = [];
    for (let offset = 0; offset < file.bytes;) {
      parts.push(Buffer.from((await agent.tool('read', { file: file.file, offset })).data.base64, 'base64'));
      offset += parts.at(-1).length;
    }
    return JSON.parse(Buffer.concat(parts).toString());
  };
  const ask = async (verb, ...args) => {
    const answer = await agent.tool('do', { verb, args });
    expect(answer.ok, [verb, ...args].join(' ') + ': ' + answer.error).toBe(true);
    return full(answer);
  };
  const visit = async () => { await agent.tool('open', { on: 'twin', seed: '1' }); await ask('go', STAR, '--arrive'); };
  try {
    await visit();
    const worlds = await ask('water', 'worlds'), sea = worlds.worlds.find(world => world.liquid === 'water');
    expect(sea.id).toBe('A1');

    const why = await ask('water', 'why', 'A1', '10', '20');
    expect(JSON.stringify(why).length).toBeGreaterThan(100);
    const chain = await ask('why');
    expect(chain.steps.map(step => step.stage)).toContain('web');

    for (const [face, path] of [['climate', 'monthKelvin'], ['weather', 'cloud'], ['waters', 'surfaceLevelM']]) {
      const changed = await ask('face', 'diff', face, path, '10', '20', '--days', '91');
      expect(changed.scale.kind, face).toMatch(/difference|names/);
      expect(changed.here, face).toBeInstanceOf(Array);
    }

    const relief = async () => {
      const { here } = await ask('face', 'read', 'ground', '10', '20');
      const leaf = here.find(leaf => leaf.path === 'reliefM');
      expect(leaf, 'ground relief above the figure at 10 20').toBeDefined();
      expect(Number.isFinite(leaf.value)).toBe(true);
      return leaf.value;
    };
    const before = await relief();
    await ask('change', 'ground', 'at', '10', '20', '2000');
    expect((await ask('changes')).changes[0]).toMatchObject({ kind: 'tile', maxDeltaM: 2000 });
    const raised = await relief();
    await ask('undo');
    expect((await ask('changes')).changes).toEqual([]);
    expect(await relief()).toBe(before);
    console.log(`ground at 10 20: ${before} m, with the hill ${raised} m, after undo ${before} m`);

    // A recording and its replay each start in a visit just opened: a system keeps the last bits of the dates it has been through.
    await agent.tool('close');
    await visit();
    await ask('flight', 'record', 'a');
    for (const words of [['time', 'step', '2'], ['turn', '40', '10'], ['time', 'step', '3'], ['lens', '1.2'], ['tp', '0.00068', '0.00058', '0.00071'], ['time', 'step', '5']]) {
      await ask(words[0], ...words.slice(1), ...words[0] === 'tp' ? [] : ['--within=1']);
    }
    expect(await ask('flight', 'stop')).toMatchObject({ steps: 6, seconds: 10 });
    const { text } = await ask('flight', 'show', 'a');
    await agent.tool('close');
    await visit();
    await ask('flight', 'load', 'a', text);
    const replayed = await ask('flight', 'replay', 'a');
    console.log(JSON.stringify(replayed));
    expect(replayed).toMatchObject({ replayed: 6, sameBits: true });
  } finally { await agent.close(); }
});
