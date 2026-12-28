import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'stuffs',
  name: 'Stuffs',
  ticket: 'stuffs',
  verbs: [{
    name: 'stuff', words: 'list [KIND or TEXT]|show NAME', inputs: 'action name?', actions: { list: [0], show: [1] }, example: 'stuff show steel',
    help: 'What a stuff is, from the one table that light, sound and ground read: weight, stiffness, strength, heat, light and radio, each with unit, range and source, measured or not',
    answer: async ({ args }) => {
      const told = (await import('./verb')).stuffAsked(args);
      if (told.ok) return told;
      const { error } = told;
      return { ok: false, error: { kind: 'usage', say: error.kind === 'unknown-stuff' ? `No stuff '${error.id}'. Use stuff list TEXT` : `stuff has no '${error.action}'. Use list or show` } };
    },
  }],
} satisfies Plug;
