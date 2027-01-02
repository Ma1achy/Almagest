import type { Plug } from '../plug/contract';
import type { LandNote, PartNote } from './told';

export default {
  id: 'deep-field',
  name: 'Insides and magnetic fields',
  ticket: 'deep-and-field',
  reads: ['births', 'crust', 'interior', 'magnetism', 'small-bodies', 'world-land'],
  jobs: {
    first: 'land',
    reads: () => Promise.all([import('../ages/catalogue'), import('../../universe/births/answer')]),
    topics: ['world crust', 'dry climate', 'world land'],
    open: async (_group, takeFor) => [(await import('./land-jobs')).landJobs(takeFor!)],
    news: async (topic, value) => {
      const { takeLand, takePart } = await import('./told');
      if (topic === 'world land') takeLand(value as LandNote);
      else takePart(topic, value as PartNote);
    },
  },
  gives: {
    interior: { from: ['births', 'small-bodies'], open: async take => (await import('./faces')).interiorsFrom(take) },
    magnetism: { from: ['births', 'small-bodies'], open: async take => (await import('./faces')).magnetismFrom(take) },
    planet: { from: ['births', 'small-bodies'], open: async take => (await import('./faces')).planetsFrom(take) },
    'world-land': { from: ['births', 'small-bodies'], open: async (take, universe) => (await import('./land-jobs')).landFrom(take, universe) },
    'ground-mean': { from: ['births', 'small-bodies'], open: async (_, universe) => (await import('./land-jobs')).meanFrom(universe) },
    crust: { from: ['births', 'interior', 'small-bodies', 'world-land'], open: async take => (await import('./crust')).crustFrom(take) },
  },
  world: { when: {}, open: async host => (await import('./magnetic-view.dev')).magneticView(host) },
  views: [{ id: 'magnetic-field', label: 'Magnetic field', sentence: 'Draw field lines and auroral ovals around the visited body.', flat: true, bare: true }],
  fields: { open: async () => (await import('../../search/field/world/inside')).insideFields },
  verbs: [{
    name: 'deep', calculates: true, words: 'presets|inside|depth|field|line|magnetic-field|wind|star|cut [body]', inputs: 'action body? latitude? longitude? height?', example: 'deep inside', needs: 'a visited star (go star)',
    actions: { presets: [0, 0], inside: [0, 1], depth: [0, 4], field: [0, 4], line: [0, 4], 'magnetic-field': [0, 1], wind: [0, 1], star: [0, 3], cut: [3, 3] },
    flags: { geometry: 'flag' },
    help: 'Say what is inside the visited body or one named, its magnetic field, the wind on it, or a star\'s surface. Use magnetic-field for drawing data, or cut with three body IDs to compare worlds.',
    answer: async ask => {
      if (ask.args[0]?.toLowerCase() === 'magnetic-field') return (await import('./magnetic-asked')).magneticAsked(ask);
      if (ask.args[0]?.toLowerCase() === 'cut') return (await import('./cut')).answerCut(ask);
      return (await import('./ask')).answerDeepField(ask);
    },
  }],
} satisfies Plug;
