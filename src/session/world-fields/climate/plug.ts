import type { Plug } from '../../plug/contract';

export default {
  id: 'world-climate',
  name: 'Climate',
  ticket: 'climate',
  reads: ['planet'],
  gives: { climate: { from: ['planet'], open: async take => (await import('./face')).climateFrom(take) } },
  fields: { open: () => import('./fields').then(m => m.climateFields) },
  verbs: [{
    name: 'climate', calculates: true, words: 'LAT LON', inputs: 'latitude:number:deg longitude:number:deg', example: 'climate 10 20', needs: 'a visited star (go star)', options: ['kind'],
    help: 'Say the climate at a place on the date of the clock. --kind names the body',
    answer: ask => import('../../../search/place-asked').then(m => m.climateAsked(ask, ask.moment)),
  }],
} satisfies Plug;
