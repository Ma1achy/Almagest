import type { Plug } from '../../session/plug/contract';

export default {
  id: 'history',
  name: 'History',
  ticket: 'history',
  reads: ['ages', 'changes', 'history'],
  gives: {
    history: { from: ['ages', 'changes'], open: async take => (await import('../../session/ages/history-face')).historyFace(take) },
  },
  verbs: [{
    name: 'history', words: '[ADDRESS or universe]', inputs: 'address?', example: 'history 9/-7/7/-12/1',
    help: 'Read dated events and their causes for the universe, an address or the visited place.',
    calculates: true,
    answer: async ask => (await import('../../session/ages/timeline')).historyAsked(ask),
  }],
} satisfies Plug;
