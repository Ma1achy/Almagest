import type { Plug } from '../../plug/contract';

export default {
  id: 'weather',
  name: 'Weather',
  ticket: 'weather',
  reads: ['planet', 'climate', 'weather'],
  gives: { weather: { from: ['planet', 'climate'], open: async take => (await import('./face')).weatherFrom(take) } },
  fields: { science: 'climate', open: () => import('./fields').then(m => m.weatherFields) },
  verbs: [{
    name: 'weather', calculates: true, words: 'LAT LON', inputs: 'latitude:number:deg longitude:number:deg', example: 'weather 10 20', needs: 'a visited star (go star)', options: ['kind', 'height'],
    help: 'Say the weather at a place now, and why. --height in metres, --kind names the body',
    answer: ask => import('../../../search/place-asked').then(m => m.weatherAsked(ask, ask.moment)),
  }, {
    name: 'storm', calculates: true, words: 'ADDRESS LAT LON [ID]', inputs: 'address:string latitude:number:deg longitude:number:deg id?',
    example: 'storm 10/273/448/247/0>8/12/3/0/17>A1 45 0', options: ['at', 'height', 'distance'],
    help: 'Read the weather and the track of one storm by world address. Give its ID or read the storm near the requested place.',
    answer: ask => import('./storm-verb').then(m => m.stormAsked(ask)),
  }],
} satisfies Plug;
