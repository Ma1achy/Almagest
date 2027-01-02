import type { Plug } from '../session/plug/contract';

export default {
  id: 'catalogue-hunt', name: 'Hunt', ticket: 'debug-hunt',
  reads: ['facts', 'web', 'ages', 'star-tree', 'native-peoples', 'hole-records', 'nebulae', 'nebula-location'],
  verbs: [{
    order: 69, name: 'find', calculates: true, words: '[WHAT [near ADDRESS]]', inputs: 'what? near? address?', example: 'find barred spiral over 4e10 suns within 100 Mpc',
    help: 'Find places and things by name, kind or catalogue number at the date of the visit. Use find kinds to list recorded kinds, near ADDRESS for the search centre, and --within for parsecs. Galaxies accept stellar mass, star formation, age, arms, bars, inclination and distance. --budget bounds the number of full galaxy records examined.',
    options: ['n', 'budget'], flags: { within: 'parsecs for recorded kinds', nearby: 'flag', tags: 'comma-separated tags', 'within-mpc': 'Mpc from the galaxy', 'within-pc': 'pc from the galaxy centre' },
    answer: async ask => (await import('./find/verb')).findAsked(ask),
  }, {
    order: 70, name: 'hunt', words: 'WHAT | progress | stop', inputs: 'what', example: 'hunt edge --seeds 1:2 --n 2',
    help: 'Mark matches without travelling. Try ringed giant by a red star, thick disc edge-on, hole, edge or brightness. Search from the web centre or the centre of a spiral. In an open visit use --background, then hunt progress or hunt stop.',
    options: ['n', 'seeds', 'level', 'background', 'budget'], flags: { background: 'flag', budget: 'maximum candidates per seed' },
    answer: async ask => (await import('./hunt')).hunt(ask),
  }] as const,
} satisfies Plug;
