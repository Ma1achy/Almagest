import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'small-body-populations',
  name: 'Small body populations',
  ticket: 'small-bodies',
  reads: ['ages'],
  gives: {
    'small-bodies': { from: ['ages'], open: async take => (await import('./face')).smallBodyFace(take) },
  },
} satisfies Plug;
