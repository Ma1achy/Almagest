import { expect, it } from 'vitest';
import { onBare, verbs } from '../../../../src/ui/verbs.mjs';
import { agent, opens } from './twin.mjs';

const STAR_WITH_AIR = 'UnS 4P6B EHH4-XB5G-9';
const run = async words => {
  const [verb, ...args] = words.split(' ');
  const travels = ['go', 'goto', 'walk', 'orbit'].includes(verb);
  const bounded = travels || ['view', 'turn', 'lens', 'time'].includes(verb) && args.length ? ['--within', travels ? '60' : '5'] : [];
  const answer = await agent.tool('do', { verb, args: [...args, ...bounded] });
  expect(answer.ok || bounded.length && /Still late/.test(answer.error), words + ': ' + answer.error).toBeTruthy();
  return answer.data;
};

it('runs the example of every bare verb on the bare twin', async () => {
  await opens();
  const own = new Set(['help', 'open', 'close', 'mcp', 'compare', 'diff', 'stats', 'sheet', 'read', 'look', 'film', 'see', 'hand', 'faults', 'stamp', 'copy']);
  const last = ['near', 'walk', 'goto'], examples = Object.entries(onBare).filter(([name]) => !own.has(name) && verbs.find(v => v.name === name).on.includes('twin')).sort(([a], [b]) => last.indexOf(a) - last.indexOf(b));
  for (const [name, [example, needs = '']] of examples) {
    if (needs.includes('(stop)')) await run('stop');
    await run(example);
    if (needs.includes('(stop)')) await run('run');
    if (name === 'go') for (const words of ['go galaxy', `go ${STAR_WITH_AIR}`]) await run(words);
  }
  const help = await agent.tool('help', { verb: 'go' });
  expect(JSON.stringify(help.data)).toContain('"bareExample":"go star"');
  const proof = await agent.tool('do', { verb: 'proof', args: ['seam'] });
  expect(proof.ok, proof.error).toBe(true);
  expect(proof.data.rows).toMatchObject([{ name: 'seam', verdict: 'holds', evidence: { distanceM: 2 } }]);
  expect((await agent.tool('do', { verb: 'proof', args: ['unknown'] })).error).toMatch(/proof list/i);
  expect((await agent.tool('close')).ok).toBe(true);
}, 420_000);
