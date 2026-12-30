import type { Plug } from '../../plug/contract';

export default {
  id: 'world-climate',
  name: 'Climate',
  ticket: 'climate',
  reads: ['planet', 'crust', 'works', 'networks', 'farmland', 'climate', 'worked-climate', 'town-impact'],
  gives: {
    climate: { from: ['planet', 'crust'], open: async take => (await import('./face')).climateFrom(take) },
    'worked-climate': { from: ['planet', 'crust', 'works'], open: async take => (await import('./face')).workedClimateFrom(take) },
    'town-impact': { from: ['networks'], open: async take => (await import('./impacts')).townImpactFrom(take) },
  },
  fields: { open: async () => [...(await import('./fields')).climateFields, ...(await import('./impact-fields')).impactFields] },
  verbs: [{
    name: 'climate', calculates: true, words: 'LAT LON', inputs: 'latitude:number:deg longitude:number:deg', example: 'climate 10 20', needs: 'a visited star (go star)', options: ['kind'],
    help: 'Say the climate at a place on the date of the clock. --kind names the body',
    answer: ask => import('../../../search/place-asked').then(m => m.climateAsked(ask, ask.moment)),
  }, {
    name: 'climate-impact', calculates: true, words: 'shade LAT LON|towns|farms LAT LON',
    inputs: 'action latitude?:number:deg longitude?:number:deg', actions: { shade: [2, 2], towns: [0, 0], farms: [2, 2] },
    flags: { address: 'world address', cell: 'cell size in metres' },
    help: 'Compare seasonal temperatures under space works, read town heat and smoke, or measure farmland cover.',
    needs: 'peoples in this universe (open --change peoples=1)', example: 'climate-impact shade 10 20 --cell 10000 --address 10/273/448/247/0>11/0/0/0/39>A1',
    answer: ask => import('./impact-asked').then(module => module.climateImpactAsked(ask)),
  }],
} satisfies Plug;
