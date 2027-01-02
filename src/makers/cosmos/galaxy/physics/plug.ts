import type { Plug } from '../../../../session/plug/contract';

export default {
  id: 'gravity',
  name: 'Galactic gravity',
  ticket: '10',
  reads: ['ages', 'galaxy', 'gravity', 'web'],
  gives: {
    gravity: { from: ['ages', 'galaxy', 'web'], open: async take => (await import('./gravity')).gravityWithWeb(take) },
  },
  verbs: [{
    name: 'gravity', calculates: true, words: 'GALAXY X Y Z', inputs: 'galaxy:place-key x:number:pc y:number:pc z:number:pc',
    example: 'gravity 10/273/448/247/0 8200 0 0',
    help: 'Give a galaxy and X Y Z in parsecs for acceleration in m/s², potential in m²/s² and dark matter in solar masses.',
    answer: async ask => (await import('./gravity')).gravityAsk(ask),
  }],
} satisfies Plug;
