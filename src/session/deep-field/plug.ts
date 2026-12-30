import type { Plug } from '../plug/contract';

export default {
  id: 'deep-field',
  name: 'Insides and magnetic fields',
  ticket: 'deep-and-field',
  reads: ['births', 'interior', 'worldPast'],
  gives: {
    interior: { from: ['births'], open: async take => (await import('./faces')).interiorsFrom(take) },
    magnetism: { from: ['births'], open: async take => (await import('./faces')).magnetismFrom(take) },
    planet: { from: ['births'], open: async take => (await import('./faces')).planetsFrom(take) },
    crust: { from: ['births', 'interior', 'worldPast'], open: async take => (await import('./crust')).crustFrom(take) },
  },
  fields: { open: async () => (await import('../../search/field/world/inside')).insideFields },
  verbs: [{
    name: 'deep', calculates: true, words: 'presets|inside|depth|field|line|wind|star|cut [body]', inputs: 'action body? latitude? longitude? height?', example: 'deep inside earth',
    actions: { presets: [0, 0], inside: [0, 1], depth: [0, 4], field: [0, 4], line: [0, 4], wind: [0, 1], star: [0, 3], cut: [3, 3] },
    flags: { geometry: 'flag' },
    help: 'Say what is inside a body, its magnetic field, the wind on it, or a star\'s surface. Use deep cut with three body IDs to compare worlds',
    answer: async ask => {
      const { args, system, moment } = ask;
      if (args[0]?.toLowerCase() === 'cut') return (await import('./cut')).answerCut(ask);
      const { answerDeepField } = await import('./ask');
      return answerDeepField(args, system, moment);
    },
  }],
} satisfies Plug;
