import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'world-ways',
  name: 'Ways and routes',
  ticket: 'ways',
  reads: ['ways', 'ground', 'waters', 'weather'],
  gives: { ways: { from: ['ground', 'waters', 'weather'], open: take => import('./face').then(m => m.openWays(take)) } },
  verbs: [{
    order: 39, name: 'way', words: 'bases|why BODY LAT LON|find BODY LAT LON LAT LON|at BODY LAT LON LAT LON|route ADDRESS BODY LAT LON LAT LON|ship WORLD WORLD|lanes [WORLD...]',
    actions: { bases: [0, 0], why: [3, 3], find: [5, 5], at: [5, 5], route: [6, 6], ship: [2, 2], lanes: [0] },
    help: 'Find a way over the visited world for a body or a mover recipe, read where it is at a time, or fly between worlds',
    example: 'way bases', options: ['at', 'kind', 'height'],
    answer: ask => ask.args[0] === 'route' ? import('./route-verb').then(m => m.routeVerb(ask)) : ask.page!('way'),
  }],
} satisfies Plug;
