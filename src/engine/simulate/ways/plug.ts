import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'world-ways',
  name: 'Ways and routes',
  ticket: 'ways',
  reads: ['ways', 'ground', 'waters', 'weather', 'life'],
  gives: { ways: { from: ['ground', 'waters', 'weather', 'life'], open: take => import('./face').then(m => m.openWays(take)) } },
  verbs: [{
    order: 39, name: 'way', words: 'bases|why BODY LAT LON|find BODY LAT LON LAT LON|at BODY LAT LON LAT LON|route ADDRESS BODY LAT LON LAT LON|ship WORLD WORLD|lanes [WORLD...]',
    actions: { bases: [0, 0], why: [3, 3], find: [5, 5], at: [5, 5], route: [6, 6], ship: [2, 2], lanes: [0] },
    help: 'Find a way over the visited world for a body or a mover recipe, read where it is at a time, or fly between worlds',
    example: 'way bases', options: ['at', 'kind', 'height'],
    answer: async ask => {
      const action = ask.args[0] ?? 'bases';
      if (action === 'bases') return (await import('./bases')).wayBases();
      if (action === 'route') return (await import('./route-verb')).routeVerb(ask);
      if (ask.page) return ask.page('way');
      return { ok: false, error: { kind: 'part-not-in-yet', what: `the addressed way ${action} tool` } };
    },
  }],
} satisfies Plug;
