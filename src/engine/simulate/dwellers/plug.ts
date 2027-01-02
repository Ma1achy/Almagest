import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'dwellers',
  name: 'Dwellers',
  ticket: 'goods-and-dwellers',
  onlyWith: 'peoples',
  reads: ['peoples', 'goods', 'ages', 'dwellers'],
  gives: { dwellers: {
    from: ['peoples', 'goods', 'ages'],
    open: (take, universe) => import('./face').then(m => m.openDwellers(take, universe)),
  } },
  verbs: [{
    name: 'dwellers', calculates: true, words: 'one TOWN NUMBER|body TOWN NUMBER|crowd TOWN',
    inputs: 'action town:integer number?:integer', actions: { one: [2, 2], body: [2, 2], crowd: [1, 1] },
    help: 'Read one member of a people: age, home, kin, work, dress, tools and what they are doing at the hour of the visit; their grown body; or how many of a town are at each thing now.',
    flags: { address: 'world address', at: 'seconds' }, needs: 'peoples in this universe (open --change peoples=1)', example: 'dwellers one 0 12 --address 10/35/-9/-16/0>9/0/1/1/69>A1',
    answer: ask => import('./asked').then(m => m.dwellersAsked(ask)),
  }],
} satisfies Plug;
