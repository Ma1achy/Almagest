import type { Plug } from '../plug/contract';

export default {
  id: 'pixel-inspection', name: 'Pixel inspection', ticket: 'debug-pixel',
  reads: ['facts', 'web', 'ages', 'galaxy', 'births', 'planet', 'ground', 'climate', 'waters', 'weather', 'life', 'peoples', 'changes'],
  gives: { facts: {
    from: ['web', 'ages', 'galaxy', 'births', 'planet', 'ground', 'climate', 'waters', 'weather', 'life', 'peoples', 'changes'],
    open: async (take, universe) => (await import('./facts')).factsFace(take, universe),
  } },
  verbs: [{
    order: 35, name: 'pixel', words: 'X Y', inputs: 'x:integer:px y:integer:px', example: 'pixel 30 40 --why', options: ['why'],
    help: 'Inspect one pixel from the top left. Show the nearest parts first, their RGB contributions and the difference from the picture. The twin only locates geometry.',
    answer: async ({ visit, args, flags }) => visit?.tools ? visit.tools.pixel(args, flags) : { ok: false, error: { kind: 'usage', say: 'Open a visit first' } },
  }, {
    name: 'facts', order: 36, words: '[ADDRESS]', inputs: 'address?', example: 'facts 10/273/448/247/0',
    help: 'Read the name, tags and measured facts at an address or catalogue number. With no address, use the visit.',
    answer: async ask => (await import('./facts/verb')).factsVerb(ask, false),
  }, {
    name: 'why', order: 37, words: '[ADDRESS] [READING]', inputs: 'address? reading?', example: 'why 10/273/448/247/0',
    help: 'Follow dated causes at an address or catalogue number. Give a step or reading to start there.',
    answer: async ask => (await import('./facts/verb')).factsVerb(ask, true),
  }],
} satisfies Plug;
