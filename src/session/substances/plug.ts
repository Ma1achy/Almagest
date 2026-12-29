import type { Plug } from '../plug/contract';

export default {
  id: 'stuffs',
  name: 'Stuffs',
  ticket: 'stuffs',
  reads: ['substances'],
  gives: {
    substances: { open: async (_take, { seed }) => (await import('./catalogue')).catalogue(seed) },
  },
  verbs: [{
    name: 'stuff', words: 'list [KIND or TEXT]|show NAME|recipe NAME', inputs: 'action name?', actions: { list: [0], show: [1], recipe: [1] }, example: 'stuff show steel',
    help: 'List substances, read their properties and sources, or inspect a named recipe and its sound properties.',
    answer: async ask => {
      const { args } = ask;
      if (args[0] === 'recipe') return (await import('./recipe')).recipeOf(args.slice(1).join(' '), ask);
      const told = (await import('./verb')).stuffAsked(args);
      if (told.ok) return told;
      const { error } = told;
      return { ok: false, error: { kind: 'usage', say: error.kind === 'unknown-stuff' ? `No stuff '${error.id}'. Use stuff list TEXT` : `stuff has no '${error.action}'. Use list or show` } };
    },
  }],
} satisfies Plug;
