import { describe, expect, it } from 'vitest';
import { onBare, verbs, wordsOf } from '../../../../src/ui/verbs.mjs';
import { agent, alone, opens } from './twin.mjs';

const run = async words => {
  const [verb, ...args] = wordsOf(words);
  const travels = ['go', 'walk', 'orbit'].includes(verb);
  const bounded = travels || ['view', 'turn', 'lens', 'time'].includes(verb) && args.length ? ['--within', travels ? '60' : '5'] : [];
  const answer = await agent.tool('do', { verb, args: [...args, ...bounded] });
  expect(answer.ok || bounded.length && /Still late/.test(answer.error), words + ': ' + answer.error).toBeTruthy();
  return answer.data;
};

const own = new Set(['help', 'open', 'close', 'mcp', 'compare', 'diff', 'stats', 'sheet', 'read', 'look', 'film', 'see', 'hand', 'faults', 'stamp', 'copy', 'beside', 'join-check', 'first-bad', 'replay']);
const last = ['near', 'walk'];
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
  describe(`runs the example of every bare verb on the bare twin > ${part}`, () => {
    it('opens', () => alone('opens', async () => {
      await opens(part === 'imagined' ? { change: 'imagined=1,peoples=1' } : {});
      if (part !== 'world') return;
      const { starWithAir } = await import('./star-with-air');
      await run(`go ${starWithAir()} --arrive`);
    }));
    it.each(examples.filter(entry => group(entry) === part))('%s', (name, [example, needs = '']) => alone(name, async () => {
      if (needs.includes('(stop)')) await run('stop');
      if (needs.includes('(tp)')) await run('tp 1 2 3');
      try {
        if (WAITING[name]) await waits(example, WAITING[name]); else await run(example);
      } finally {
        if (needs.includes('(stop)')) await run('run');
        if (name === 'go') await run('go galaxy');
      }
    }),
    // source: suite/trunk of 1 January, the slowest good example took 157 s; sixteen of the imagined ones ran on past the hour of their runner
    part === 'imagined' ? 120_000 : 240_000);
    if (part === 'tools') it('tells the bare example in its help and holds its proofs', () => alone('help and proofs', async () => {
      const help = await agent.tool('help', { verb: 'go' });
      expect(JSON.stringify(help.data)).toContain(`"bareExample":${JSON.stringify(onBare.go[0])}`);
      const proof = await agent.tool('do', { verb: 'proof', args: ['seam'] });
      expect(proof.ok, proof.error).toBe(true);
      expect(proof.data.rows).toMatchObject([{ name: 'seam', verdict: 'holds', evidence: { distanceM: 2 } }]);
      expect((await agent.tool('do', { verb: 'proof', args: ['unknown'] })).error).toMatch(/proof list/i);
    }));
    it('closes', () => alone('closes', async () => { expect((await agent.tool('close')).ok).toBe(true); }));
  });
}
