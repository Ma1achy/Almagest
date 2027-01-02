import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'goods',
  name: 'Goods and works',
  ticket: 'goods-and-dwellers',
  onlyWith: 'peoples',
  reads: ['peoples', 'goods'],
  gives: { goods: {
    from: ['peoples'],
    open: (take, universe) => import('./face').then(m => m.openGoods(take, universe)),
  } },
  verbs: [{
    name: 'goods', calculates: true, words: 'summary|town NUMBER|trade|why',
    inputs: 'action town?:integer', actions: { summary: [0, 0], town: [1, 1], trade: [0, 0], why: [0, 0] },
    help: 'Read what a people makes from what, its works, stocks, prices and trade, at the date of the visit: the whole world, one town by its number, the loads on the roads, or why the next ability is not theirs yet.',
    flags: { address: 'world address', at: 'seconds' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'goods summary --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: ask => import('./asked').then(m => m.goodsAsked(ask)),
  }],
} satisfies Plug;
