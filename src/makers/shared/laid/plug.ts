import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'laid-records',
  name: 'Laid records and real sky',
  ticket: '72',
  causes: {
    realSky: { name: 'Real sky', unit: '0 off, 1 over universe 1, 2 over any', usual: 0, least: 0, most: 2, step: 1 },
    keptPlaces: { name: 'Kept places', unit: 'on/off', usual: 1, least: 0, most: 1, step: 1 },
  },
  gives: {
    laid: {
      open: async (_, universe) => (await import('./face')).laidFace(universe),
    },
  },
  fields: {
    science: 'generation',
    open: async () => (await import('./fields')).laidFields,
  },
  views: [{
    id: 'real-sky',
    label: 'Real sky blend',
    sentence: 'Show where Hipparcos catalogue stars hand over to generated stars and which addresses carry laid records.',
    scale: 'Cyan for catalogue share 1 fading to slate for generated stars',
  }],
  doctor: ({ seed, how }) => {
    const sky = how.systems?.['laid-records.realSky'] ?? 0, realOn = sky >= 2 || sky === 1 && seed === 1;
    const keptOn = (how.systems?.['laid-records.keptPlaces'] ?? 1) > 0;
    return {
      of: 'laid records',
      state: 'healthy',
      says: `Seed ${seed}: real sky ${realOn ? 'on' : 'off'}, kept places ${keptOn ? 'on' : 'off'}.`,
      next: 'laid check',
    };
  },
  verbs: [{
    order: 61,
    name: 'laid',
    calculates: true,
    words: 'status|at|sky|kept|surveys|why|check [address|distanceKpc] [lum1e6LsunR]',
    inputs: 'action address? more?',
    actions: { status: [0, 0], at: [0, 1], sky: [0, 2], kept: [0, 1], surveys: [0, 0], why: [0, 1], check: [0, 0] },
    help: 'Inspect real-sky near stars, kept places laid over addresses, and Milky Way survey differences. Units: kpc, pc, V mag.',
    example: 'laid sky 0.05 1e-6',
    answer: async ask => (await import('./verb')).laidVerb(ask),
  }],
} satisfies Plug;
