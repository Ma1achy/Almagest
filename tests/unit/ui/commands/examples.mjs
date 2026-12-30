import { expect, it } from 'vitest';
import { onBare, verbs, wordsOf } from '../../../../src/ui/verbs.mjs';
import { agent, opens } from './twin.mjs';

const run = async words => {
  const [verb, ...args] = wordsOf(words);
  const travels = ['go', 'goto', 'walk', 'orbit'].includes(verb);
  const bounded = travels || ['view', 'turn', 'lens', 'time'].includes(verb) && args.length ? ['--within', travels ? '60' : '5'] : [];
  const answer = await agent.tool('do', { verb, args: [...args, ...bounded] });
  expect(answer.ok || bounded.length && /Still late/.test(answer.error), words + ': ' + answer.error).toBeTruthy();
  return answer.data;
};

const own = new Set(['help', 'open', 'close', 'mcp', 'compare', 'diff', 'stats', 'sheet', 'read', 'look', 'film', 'see', 'hand', 'faults', 'stamp', 'copy', 'beside', 'join-check']);
const last = ['near', 'walk', 'goto'];
const examples = Object.entries(onBare)
  .filter(([name]) => !own.has(name) && verbs.find(v => v.name === name).on.includes('twin'))
  .sort(([a], [b]) => last.indexOf(a) - last.indexOf(b));

const AT_WORLD = />\w+-?\w*(?:\s|$)/;

function group([name, [example, needs = '']]) {
  if (needs.includes('in this universe')) return 'imagined';
  if (needs.includes('star') || ['turn', 'lens', 'orbit', 'change', 'changes', 'undo', 'redo'].includes(name)) return 'world';
  if (['go', 'tp', 'time', 'speed', 'seed', 'view', 'debug', 'fps', 'clear', 'bench', 'state', 'where', 'set', 'frame', 'lod', 'views', 'check', 'pixel'].includes(name)) return 'flight';
  return AT_WORLD.test(example) ? 'grounds' : 'tools';
}

// Each leaves this list when its giver answers: the command must then hold.
const LINEAGES = 'Not in yet: dated tool-using lineages in the life web';
const WAITING = {
  'lens-ray': 'Not in yet: the position and axes of this galaxy in the sight line',
  microlens: 'Not in yet: dated stellar and compact-object tracks along this sightline',
  ...Object.fromEntries(['building', 'building-plots', 'boat-berth', 'dwellers', 'farmland', 'goods', 'infrastructure', 'machine-sites', 'settlements', 'civilisations', 'climate-impact'].map(name => [name, LINEAGES])),
  enclosures: 'There is no an enclosure at this address at 10/273/448/247/0',
  machine: 'There is no a world for a machine at 10/273/448/247/0',
};
const waits = async (words, fault) => {
  const [verb, ...args] = wordsOf(words);
  expect((await agent.tool('do', { verb, args })).error, words).toBe(fault);
};

export function checkExamples(part) {
  it(`runs the example of every bare verb on the bare twin > ${part}`, async () => {
    await opens(part === 'imagined' ? { change: 'imagined=1,peoples=1' } : {});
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
