import type { ToolPlug as Plug } from '../plug/cards';

export default {
  id: 'waters',
  name: 'Seas and standing water',
  ticket: 'waters',
  reads: ['planet', 'crust', 'world-land', 'climate', 'weather', 'waters', 'first-waters', 'light', 'changes', 'ages', 'star-tree'],
  finders: [
    { names: ['seas', 'world with seas'], read: async ask => (await import('./find')).findSeas(ask) },
  ],
  gives: { waters: { from: ['planet', 'crust', 'climate', 'weather', 'changes'], open: async (take, universe) => (await import('./face')).watersFrom(take, universe) },
    'first-waters': { from: ['planet', 'world-land'], open: async take => (await import('./first')).firstWatersFrom(take) } },
  jobs: {
    later: 'first-tile',
    open: async (_group, takeFor) => [(await import('./ahead-jobs')).waterJobs(takeFor!), (await import('./tile-job')).waterJobs(takeFor!)],
    reads: () => import('./first'),
  },
  changes: { withdrawalM3Yr: { of: 'ground', name: 'Annual freshwater use', unit: 'm³/year', range: [0, Number.MAX_VALUE], usual: 0 } },
  world: { under: ['ground'], open: async host => (await import('./world')).waterWorld(host) },
  picture: { host: 'water', open: async lease => (await import('../../engine/render/waters/pass.gpu')).waterLater(lease) },
  views: [
    { id: 'surface', label: 'Water surface', sentence: 'Show the liquid surface and its depth zone.', flat: true },
    { id: 'depth', label: 'Water depth', sentence: 'Show the depth from the surface to the bed.', scale: 'Depth in metres by powers of ten', flat: true },
    { id: 'flow', label: 'Water flow', sentence: 'Show surface flow speed.', scale: 'Speed in metres per second by powers of ten', flat: true },
    { id: 'ice', label: 'Ice cover', sentence: 'Show the share of the surface covered by ice.', scale: 'Black 0 to white 1', flat: true },
    { id: 'foam', label: 'Wave foam', sentence: 'Show the share of the surface covered by foam.', scale: 'Black 0 to white 1', flat: true },
    { id: 'light', label: 'Light entering water', sentence: 'Show direct light transmitted through the liquid surface.', scale: 'Fraction of the brightest sample in the view', flat: true },
    { id: 'waves', label: 'Wave height', sentence: 'Show displacement above and below still water.', scale: 'Blue below, grey at, red above still water', flat: true },
  ],
  fields: { open: () => import('./fields').then(m => [...m.addressedWaterFields, m.runoffSupplyField]) },
  doctor: async (ask, take) => (await import('./doctor')).waterDoctor(ask, take),
  verbs: [{
    name: 'water', calculates: true, words: 'worlds|at|why|light|tides|waves|depth|float|harbour|runoff BODY LAT LON|cut BODY LAT LON LAT LON|debug BODY level|flow|depth|waves|tides|ice|zones|budget BODY|balance BODY [PLACES]|supply BODY [LAT LON]',
    inputs: 'action? body? first? second? third? fourth?', example: 'water worlds', needs: 'a visited star (go star)', options: ['at', 'change', 'height', 'distance'],
    actions: { worlds: [0, 0], at: [1, 3], why: [1, 3], light: [1, 3], tides: [1, 3], waves: [1, 3], depth: [1, 3], float: [1, 3], harbour: [1, 3], runoff: [3, 3], cut: [1, 5], debug: [1, 2], budget: [1, 1], balance: [1, 2], supply: [1, 3] },
    help: 'Read level, depth, flow, tide and waves by world address or body ID. Use why for causes, light for direct light in nanomaggies, and runoff for flow in cubic metres per second. Supply gives annual freshwater runoff and saved use in cubic metres per year. --at is in seconds and --distance is the sample width in metres.',
    answer: ask => import('./ask').then(m => m.waterAsked(ask)),
  }],
} satisfies Plug;
