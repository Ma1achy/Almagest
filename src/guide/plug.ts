import type { ToolPlug as Plug } from '../session/plug/cards';

export default {
  id: 'field-guide',
  name: 'Field guide',
  ticket: '197',
  reads: ['facts', 'records', 'life', 'peoples', 'guide'],
  gives: {
    guide: {
      from: ['facts', 'records', 'life', 'peoples'],
      open: async (take, universe) => (await import('./face')).guideFace(take, universe),
    },
  },
  fields: {
    science: 'generation',
    open: async () => (await import('./fields')).guideFields,
  },
  world: { when: {}, open: async host => (await import('./views/discoveries.dev')).guideView(host) },
  views: [{
    id: 'discoveries',
    label: 'Field guide sightings',
    sentence: 'Mark photographed and unphotographed subjects in the current view without revealing hidden finds.',
    scale: 'Gold for photographed entries, dim outline for open entries',
  }],
  doctor: ({ seed, address }) => ({
    of: 'field guide',
    state: 'healthy',
    says: `Field guide ready on seed ${seed}${address ? ` at ${address}` : ''}, reading live universe faces.`,
    next: 'guide check',
  }),
  verbs: [{
    order: 72,
    name: 'guide',
    calculates: true,
    words: 'status|entries|show|photograph|atlas|why|check [id|layer|draw] [more...]',
    inputs: 'action target? more?',
    actions: { status: [0, 0], entries: [0, 1], show: [1, 1], photograph: [1, 3], atlas: [0, 2], why: [0, 0], check: [0, 0] },
    flags: { address: 'place address key to inspect', layer: 'universe|system|world|life|people' },
    help: 'Read the true-universe field guide, fill entries from photographs, inspect atlas world designs, or check unavailable faces.',
    example: 'guide entries universe',
    answer: async ask => (await import('./verb')).guideVerb(ask),
  }],
} satisfies Plug;
