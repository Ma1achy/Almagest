import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'infrastructure',
  name: 'Infrastructure',
  ticket: 'infrastructure',
  world: { under: ['systems'], open: host => import('../../../engine/render/networks/open').then(m => m.openInfrastructure(host)) },
  onlyWith: 'peoples',
  reads: ['peoples', 'works', 'ages', 'changes', 'networks'],
  verbs: [{
    name: 'infrastructure', calculates: true, words: 'summary|workshops|vehicles|stock PLOT ITEMS|count REGION COUNT|net [KIND]|trace NODE|cut LINK [LINK...]|close LINK|years|slots|why|trade RATION',
    inputs: 'action input?:string count?:string', actions: { summary: [0, 0], workshops: [0, 0], vehicles: [0, 0], stock: [2, 2], count: [2, 2], net: [0, 1], trace: [1, 1], cut: [1], close: [1, 1], years: [0, 0], slots: [0, 0], why: [0, 0], trade: [1, 1] },
    help: 'Read water, power and other networks at the date of the visit, inspect a cut, or close one link on this visit. Stock records each material and its mass in kilograms. Count records opening grams and capacity in grams, then optional comma-separated movements in grams. Trade uses a ration in kilograms per person per day.',
    flags: { address: 'body address', scope: 'network scope address' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'infrastructure summary --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: ask => import('../../../engine/simulate/networks/asked').then(m => m.infrastructureAsked(ask)),
  }],
  gives: { networks: {
    from: ['peoples', 'works', 'ages', 'changes'],
    open: (take, universe) => import('../../../engine/simulate/networks/face').then(m => m.openNetworks(take, universe)),
  } },
  changes: { stock: { of: 'thing', name: 'Workshop stock', unit: 'kg' }, foodCount: { of: 'thing', name: 'Food count', unit: 'g' }, closedLink: { of: 'body', name: 'Close network link', unit: 'link ID' } },
  fields: { open: () => import('../../../search/field/world/networks').then(m => m.infrastructureFields) },
} satisfies Plug;
