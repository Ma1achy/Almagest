import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'gpu-crowds',
  name: 'Chip crowds',
  ticket: '98, 244',
  reads: ['light'],
  verbs: [{
    name: 'crowds',
    calculates: true,
    words: '[stats|passes|why|proof] [horizon|blocks|shell]',
    inputs: 'action? profile?',
    actions: { stats: [0, 0], passes: [0, 0], why: [0, 0], proof: [0, 1] },
    example: 'crowds stats',
    help: 'Read chip crowd counts sent, drawn and hidden, switchable pass flags, bytes held, or run a seeded distribution check.',
    answer: async ask => (await import('./inspect')).answerCrowdsVerb(ask),
  }],
  fields: { open: async () => [(await import('./inspect')).crowdDrawnField] },
  doctor: async ({ seed }) => (await import('./inspect')).checkCrowds(seed),
  views: [
    { id: 'levels', label: 'Crowd levels', sentence: 'Colour each surviving instance by the LOD level chosen on the chip.', flat: true },
    { id: 'culling', label: 'Crowd culling', sentence: 'Inspect surviving instances against frustum, sub-pixel and occlusion hides.', flat: true },
    { id: 'growth', label: 'Crowd growth', sentence: 'Show newly arrived chunks emerging smoothly from their parent.', flat: true },
  ],
} satisfies Plug;
