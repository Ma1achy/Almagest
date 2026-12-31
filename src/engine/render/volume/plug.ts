import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'interstellar',
  name: 'Gas and stars',
  ticket: '10',
  reads: ['ages', 'galaxy', 'gas-levels', 'nebulae', 'light'],
  world: {
    under: ['galaxies'],
    prime: true,
    open: async host => (await import('./scene/interstellar')).interstellar(host),
  },
  verbs: [{
    name: 'radiance', calculates: true, words: 'why', inputs: 'action address', actions: { why: [1, 1] },
    example: 'radiance why 10/273/448/247/0', help: 'Read visible band power in watts and the live ray sample count when available.',
    answer: async ask => (await import('./scene/measure')).measure(ask),
  }],
  doctor: async (ask, take) => (await import('./scene/measure')).check(ask, take),
  views: [
    { id: 'light', label: 'Light', sentence: 'Read all light in depth order before exposure.', flat: true },
    { id: 'samples', label: 'Ray samples', sentence: 'Count contributing samples along each ray.', flat: true },
    { id: 'fronts', label: 'Nebula sources', sentence: 'Show resolved diameters and link ionised regions to their brightest stars.', flat: true, marks: { levels: ['interstellar/fronts'], layers: ['lines', 'marks'] } },
    { id: 'layers', label: 'Matter levels', sentence: 'Show the nested volume cells at the eye. Inspect their mass and light.', flat: true },
  ],
} satisfies Plug;
