import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'lineage',
  name: 'Tree of life',
  ticket: 'life-changes',
  reads: ['ages', 'changes'],
  gives: { lineage: {
    from: ['ages', 'changes'],
    open: async (take, universe) => (await import('./face')).openLineage(take, universe),
  } },
  changes: {
    light: { of: 'body', name: 'Starlight on the world', unit: 'times today' },
    water: { of: 'body', name: 'Share of the world under sea', unit: 'share', range: [0, 1] },
    greenhouse: { of: 'body', name: 'Warming of the air', unit: 'K', range: [0, 300] },
    extinct: { of: 'body', name: 'Ended branch of the tree of life', unit: 'branch ID' },
  },
  verbs: [{
    name: 'tree', calculates: true, words: 'living|branch [ID]|knock [AGE_GYR]', inputs: 'action first?:string second?:string third?:string',
    actions: { living: [0, 1], branch: [1, 2], knock: [0, 1] },
    help: 'The tree of life of a world by its address: who lives at an age in billions of years, one branch with its traits and body, or what a change to light, sea, air or one branch does, step by step. --kind BODY takes a body of the visited star, --light --water --greenhouse --without make the change from --since.',
    example: 'tree knock 4.5 --light 0.9 --since 4.2',
    flags: {
      kind: 'body of the visited star', light: 'starlight times today', water: 'share of the world under sea', greenhouse: 'warming of the air, K',
      without: 'branch ID to end', since: 'age of the world in Gyr when the change comes, by default 0.1 Gyr before',
    },
    answer: async ask => (await import('./verb')).lineageVerb(ask),
  }],
} satisfies Plug;
