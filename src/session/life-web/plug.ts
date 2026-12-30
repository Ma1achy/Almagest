import type { ToolPlug as Plug } from '../plug/cards';

export default {
  id: 'life-web',
  name: 'Web of life',
  ticket: 'life-web',
  reads: ['life', 'ages', 'changes', 'ground', 'climate', 'waters', 'minerals', 'star-tree'],
  finders: [
    { names: ['forest', 'forests'], read: async ask => (await import('./find')).findForest(ask) },
  ],
  gives: { life: {
    from: ['ages', 'changes', 'ground', 'climate', 'waters', 'minerals'],
    open: async (take, universe) => (await import('./face')).openLife(take, universe),
  }, crowds: {
    from: ['ages', 'changes', 'ground', 'life'],
    open: async (take, universe) => (await import('./crowds')).openCrowds(take, universe),
  } },
  changes: { taken: { of: 'body', name: 'Taken away', unit: 'one thing ID' }, extinct: { of: 'body', name: 'Removed species', unit: 'species ID' } },
  doctor: (asked, take) => import('./reserve-tools').then(m => m.fuelDoctor(asked, take)),
  fields: { open: async () => [...(await import('../../search/field/world/life')).lifeFields, (await import('./reserve-tools')).fuelReserveField] },
  verbs: [{
    name: 'life', calculates: true, words: 'web|kinds|numbers|fuels|why|gone|remove [KIND] LAT LON|evolution|reserves|crowds|ones LAT LON|take ID', inputs: 'action first?:string second?:string third?:string', actions: { web: [2, 2], kinds: [2, 2], numbers: [2, 2], fuels: [2, 2], why: [3, 3], gone: [3, 3], remove: [3, 3], evolution: [0, 0], reserves: [0, 0], crowds: [2, 2], ones: [2, 2], take: [1, 1] },
    help: 'Read who lives here and the stage of life at this date. crowds counts them in the cell of --cell metres, ones lists single ones, take removes one until it grows again. Fuel reserves give kilograms of buried carbon by region. Use --address to choose a body.',
    example: 'life web 10 20', needs: 'a visited star (go star)', options: ['kind'],
    flags: { address: 'body address for an addressed life sample or saved species removal', cell: 'footprint in metres' },
    answer: ask => ask.flags.address || ['remove', 'evolution', 'reserves', 'fuels', 'crowds', 'ones', 'take'].includes(ask.args[0] ?? '')
      ? import('./at').then(m => m.lifeAtAddress(ask))
      : import('./ask').then(m => m.lifeAsked(ask)),
  }],
} satisfies Plug;
