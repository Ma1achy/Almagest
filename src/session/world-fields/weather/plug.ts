import type { Plug } from '../../plug/contract';

export default {
  id: 'weather',
  name: 'Weather',
  ticket: 'weather',
  fields: { science: 'climate', open: () => import('./fields').then(m => m.weatherFields) },
  verbs: [{
    name: 'weather', calculates: true, words: 'LAT LON', inputs: 'latitude:number:deg longitude:number:deg', example: 'weather 10 20', needs: 'a visited star (go star)', options: ['kind', 'height'],
    help: 'Say the weather at a place now, and why. --height in metres, --kind names the body',
    answer: ask => import('../../../search/place-asked').then(m => m.weatherAsked(ask, ask.moment)),
  }],
} satisfies Plug;
