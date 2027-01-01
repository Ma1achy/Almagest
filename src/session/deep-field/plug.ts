import type { Plug } from '../plug/contract';
import type { PartNote } from './globe';

export default {
  id: 'deep-field',
  name: 'Insides and magnetic fields',
  ticket: 'deep-and-field',
  reads: ['births', 'interior', 'world-land'],
  jobs: {
    topics: ['world crust', 'dry climate'],
    open: async (_group, takeFor) => [(await import('./land-jobs')).landJobs(takeFor!)],
    news: async (topic, value) => { (await import('./globe')).takePart(topic, value as PartNote); },
  },
  gives: {
    interior: { from: ['births'], open: async take => (await import('./faces')).interiorsFrom(take) },
    magnetism: { from: ['births'], open: async take => (await import('./faces')).magnetismFrom(take) },
    planet: { from: ['births'], open: async take => (await import('./faces')).planetsFrom(take) },
    'world-land': { from: ['births'], open: async (take, universe) => (await import('./land-jobs')).landFrom(take, universe) },
    crust: { from: ['births', 'interior', 'world-land'], open: async take => (await import('./crust')).crustFrom(take) },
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
