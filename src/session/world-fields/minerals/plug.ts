import type { Plug } from '../../plug/contract';

export default {
  id: 'minerals',
  name: 'Minerals and elements',
  ticket: 'minerals',
  fields: { open: () => import('./fields').then(m => [...m.planetMineralFields, ...m.groundMineralFields]) },
  verbs: [{
    name: 'minerals', calculates: true, words: 'LAT LON', inputs: 'latitude:number:deg longitude:number:deg', example: 'minerals 10 20', needs: 'a visited star (go star)', options: ['kind'],
    help: 'Say the rock, minerals, elements, ores and ices at a place. --kind names the body',
    answer: ask => import('../../../search/place-asked').then(m => m.mineralsAsked(ask, ask.moment)),
  }],
} satisfies Plug;
