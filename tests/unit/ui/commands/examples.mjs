import { expect, it } from 'vitest';
import { onBare, verbs } from '../../../../src/ui/verbs.mjs';
import { agent, opens } from './twin.mjs';

const run = async words => {
  const [verb, ...args] = words.split(' ');
  const travels = ['go', 'goto', 'walk', 'orbit'].includes(verb);
  const bounded = travels || ['view', 'turn', 'lens', 'time'].includes(verb) && args.length ? ['--within', travels ? '60' : '5'] : [];
  const answer = await agent.tool('do', { verb, args: [...args, ...bounded] });
  expect(answer.ok || bounded.length && /Still late/.test(answer.error), words + ': ' + answer.error).toBeTruthy();
  return answer.data;
};

const own = new Set(['help', 'open', 'close', 'mcp', 'compare', 'diff', 'stats', 'sheet', 'read', 'look', 'film', 'see', 'hand', 'faults', 'stamp', 'copy']);
const last = ['near', 'walk', 'goto'];
const examples = Object.entries(onBare)
  .filter(([name]) => !own.has(name) && verbs.find(v => v.name === name).on.includes('twin'))
  .sort(([a], [b]) => last.indexOf(a) - last.indexOf(b));

function group([name, [, needs = '']]) {
  if (needs.includes('star') || ['turn', 'lens', 'orbit', 'change', 'changes', 'undo', 'redo'].includes(name)) return 'world';
  if (['go', 'tp', 'time', 'speed', 'seed', 'view', 'debug', 'fps', 'clear', 'bench', 'state', 'where', 'set', 'frame', 'lod', 'views', 'check', 'pixel'].includes(name)) return 'flight';
  return 'tools';
}

// Each leaves this list when its giver answers: the command must then hold.
const WAITING = { things: 'ground' };
const waits = async (words, face) => {
  const [verb, ...args] = words.split(' ');
  expect((await agent.tool('do', { verb, args })).error, words).toBe(`Not in yet: ${face}, which ${verb} reads`);
};

export function checkExamples(part) {
  it(`runs the example of every bare verb on the bare twin > ${part}`, async () => {
    await opens();
    if (part === 'world') {
      const { starWithAir } = await import('./star-with-air');
      await run(`go ${starWithAir()} --arrive`);
    }
    for (const [name, [example, needs = '']] of examples.filter(entry => group(entry) === part)) {
      if (needs.includes('(stop)')) await run('stop');
      if (needs.includes('(tp)')) await run('tp 1 2 3');
      if (WAITING[name]) await waits(example, WAITING[name]); else await run(example);
      if (needs.includes('(stop)')) await run('run');
      if (name === 'go') await run('go galaxy');
    }
    if (part === 'tools') {
      const help = await agent.tool('help', { verb: 'go' });
      expect(JSON.stringify(help.data)).toContain('"bareExample":"go star"');
      const proof = await agent.tool('do', { verb: 'proof', args: ['seam'] });
      expect(proof.ok, proof.error).toBe(true);
      expect(proof.data.rows).toMatchObject([{ name: 'seam', verdict: 'holds', evidence: { distanceM: 2 } }]);
      expect((await agent.tool('do', { verb: 'proof', args: ['unknown'] })).error).toMatch(/proof list/i);
    }
    expect((await agent.tool('close')).ok).toBe(true);
  });
}
