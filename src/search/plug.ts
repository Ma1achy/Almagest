import type { Plug } from '../session/plug/contract';

export default {
  id: 'catalogue-hunt', name: 'Hunt', ticket: 'debug-hunt',
  reads: ['facts', 'web', 'ages', 'star-tree'],
  verbs: [{
    order: 60, name: 'find', words: '[NAME] [ADDRESS]', inputs: 'name? address?', example: 'find galaxy 10/273/448/247/0',
    help: 'Find places and things by name, tag or catalogue number. Use a galaxy address and a radius to search the web in Mpc or stars in pc. Return marks and previews.',
    options: ['n'], flags: { nearby: 'flag', tags: 'comma-separated tags', 'within-mpc': 'Mpc from the galaxy', 'within-pc': 'pc from the galaxy centre' },
    answer: async ask => (await import('./find/verb')).findPlaces(ask),
  }, {
    order: 61, name: 'hunt', words: 'WHAT | progress | stop', inputs: 'what', example: 'hunt edge --seeds 1:2 --n 2',
    help: 'Mark matches without travelling. Try ringed giant by a red star, thick disc edge-on, hole, edge or brightness. Search from the web centre or the centre of a spiral. In an open visit use --background, then hunt progress or hunt stop.',
    options: ['n', 'seeds', 'level', 'background', 'budget'], flags: { background: 'flag', budget: 'maximum candidates per seed' },
    answer: async ask => (await import('./hunt')).hunt(ask),
  }] as const,
} satisfies Plug;
