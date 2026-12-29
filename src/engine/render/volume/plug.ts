import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'interstellar',
  name: 'Gas and stars',
  ticket: '10',
  reads: ['gas-levels', 'nebulae'],
  world: {
    under: ['galaxies'],
    open: async host => (await import('./scene/interstellar')).interstellar(host),
  },
  views: [
    { id: 'fronts', label: 'Nebula sources', sentence: 'Show resolved diameters and link ionised regions to their brightest stars.', flat: true },
    { id: 'layers', label: 'Matter levels', sentence: 'Show the nested volume cells at the eye. Inspect their mass and light.', flat: true },
  ],
} satisfies Plug;
