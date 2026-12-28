import type { Plug } from '../session/plug/contract';

export default {
  id: 'catalogue-hunt', name: 'Hunt', ticket: 'debug-hunt',
  verbs: [{
    order: 61, name: 'hunt', words: 'WHAT | progress | stop', inputs: 'what', example: 'hunt edge --seeds 1:2 --n 2',
    help: 'Mark matches without travelling. Try ringed giant by a red star, thick disc edge-on, hole, edge or brightness. Search from the web centre or the centre of a spiral. In an open visit use --background, then hunt progress or hunt stop.',
    options: ['n', 'seeds', 'level', 'background', 'budget'], flags: { background: 'flag', budget: 'maximum candidates per seed' },
    answer: async ask => (await import('./hunt')).hunt(ask),
  }],
} satisfies Plug;
