import type { Plug } from '../plug/contract';

export default {
  id: 'deep-field',
  name: 'Insides and magnetic fields',
  ticket: 'deep-and-field',
  fields: { open: async () => (await import('../../search/field/world/inside')).insideFields },
  verbs: [{
    name: 'deep', calculates: true, words: 'presets|inside|depth|field|line|wind|star [body]', inputs: 'action body? latitude? longitude? height?', example: 'deep inside earth',
    actions: { presets: [0, 0], inside: [0, 1], depth: [0, 2], field: [0, 4], line: [0, 4], wind: [0, 1], star: [0, 3] },
    help: 'Say what is inside a body, its magnetic field, the wind on it, or a star\'s surface. A body of the visited star, or one of the presets',
    answer: async ({ args, system, moment }) => {
      const { answerDeepField } = await import('./ask');
      return answerDeepField(args, system, moment);
    },
  }],
} satisfies Plug;
