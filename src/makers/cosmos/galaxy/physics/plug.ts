import type { Plug } from '../../../../session/plug/contract';

export default {
  id: 'gravity',
  name: 'Galactic gravity',
  ticket: '10',
  reads: ['galaxy', 'gravity'],
  gives: {
    gravity: { from: ['galaxy'], open: async take => (await import('./gravity')).gravity(take) },
  },
  verbs: [{
    name: 'gravity', calculates: true, inputs: 'galaxy x y z', example: 'gravity milky-way 8200 0 0',
    help: 'Give a galaxy and X Y Z in parsecs for acceleration in m/s², potential in m²/s² and dark matter in solar masses.',
    answer: async ask => (await import('./gravity')).gravityAsk(ask),
  }],
} satisfies Plug;
