import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'settlements',
  name: 'Settlements',
  ticket: 'settlements',
  world: { under: ['systems'], open: host => import('../../../engine/render/settlements/open').then(m => m.openSettlements(host)) },
  onlyWith: 'peoples',
  reads: ['ages', 'life', 'minerals', 'interior', 'crust', 'ground', 'waters', 'climate', 'ways', 'substances', 'peoples', 'native-peoples', 'star-tree', 'star-around', 'civilisations', 'changes', 'buildings'],
  finders: [
    { names: ['peoples', 'people', 'inhabited'], read: async ask => (await import('./find')).findPeoples(ask, 'people') },
    { names: ['town', 'towns', 'settlement'], read: async ask => (await import('./find')).findPeoples(ask, 'town') },
    { names: ['ruin', 'ruins'], read: async ask => (await import('./find')).findPeoples(ask, 'ruin') },
  ],
  changes: {
    treatyWith: { of: 'star', name: 'Treaty with another people', unit: 'star address' },
    atWarWith: { of: 'star', name: 'War with another people', unit: 'star address' },
  },
  views: [{ id: 'land', label: 'Farms and pasture', sentence: 'Show field and pasture boundaries at the date of the visit.', flat: true, bare: true }],
  doctor: (ask, take) => import('../../../engine/simulate/settlements/asked').then(m => m.settlementsDoctor(ask, take)),
  verbs: [{
    name: 'settlements', calculates: true, words: 'summary|sites [REGION]|land [REGION]|town [SITE]|routes [REGION]|why [SITE]|native|history|remains SITE',
    inputs: 'action input?:string', actions: { summary: [0, 0], sites: [0, 1], land: [0, 1], town: [0, 1], routes: [0, 1],
      why: [0, 1], native: [0, 0], history: [0, 0], remains: [1, 1] },
    help: 'Read towns, routes and ruins. Native checks for peoples that arose here. History samples twenty dates. Remains reads building decay for up to eight plots by default.',
    flags: { address: 'body address', at: 'seconds', ticks: 'exact clock ticks', many: 'how many buildings' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'settlements sites --at 0 --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: async ask => {
      const { settlementDate } = await import('./date');
      const date = settlementDate(ask);
      if (!date.ok) return date;
      if (ask.args[0] === 'history') {
        const { settlementsHistory } = await import('./history-asked');
        return settlementsHistory({ ...ask, moment: date.value });
      }
      if (ask.args[0] === 'remains') {
        const { remainsAsked } = await import('./remains-asked');
        return remainsAsked({ ...ask, moment: date.value });
      }
      const { settlementsAsked } = await import('../../../engine/simulate/settlements/asked');
      return settlementsAsked({ ...ask, moment: date.value });
    },
  }, {
    name: 'civilisations', calculates: true, words: 'star|relation OTHER_STAR',
    actions: { star: [0, 0], relation: [1, 1] },
    help: 'Read a star’s claims, ruins and light, or compare the holders and recorded agreements of two stars. Supply --from X,Y,Z in parsecs to read it as seen from afar.',
    flags: { address: 'star address', from: 'observer coordinates in parsecs', at: 'seconds' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'civilisations star --from 0,0,0 --address 10/35/-9/-16/0>9/0/1/1/69',
    answer: async ask => {
      const { settlementDate } = await import('./date');
      const date = settlementDate(ask);
      if (!date.ok) return date;
      const { civilisationAsked } = await import('../../../engine/simulate/settlements/stars/asked');
      return civilisationAsked({ ...ask, moment: date.value });
    },
  }] as const,
  gives: {
    civilisations: { from: ['star-around', 'ages', 'native-peoples', 'life', 'minerals', 'interior', 'crust'], open: (take, universe) => import('../../../engine/simulate/settlements/civilisations').then(m => m.openCivilisations(take, universe)) },
    'native-peoples': { from: ['changes', 'ages', 'life', 'minerals', 'interior', 'crust', 'waters'], open: (take, universe) => import('../../../engine/simulate/settlements/native').then(m => m.openNativePeoples(take, universe)) },
    peoples: {
      from: ['changes', 'native-peoples', 'civilisations', 'ages', 'life', 'minerals', 'ground', 'waters', 'climate', 'ways', 'substances'],
      open: async (take, universe) => {
        const [{ openPeoples }, { withSurfacePlans }] = await Promise.all([
          import('../../../engine/simulate/settlements/face'), import('./people/surface-face'),
        ]);
        return withSurfacePlans(await openPeoples(take, universe));
      },
    },
  },
} satisfies Plug;
