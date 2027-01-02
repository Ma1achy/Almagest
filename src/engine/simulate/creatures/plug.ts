import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'grown-bodies',
  name: 'Grown bodies',
  ticket: 'many-media',
  reads: ['bodies', 'life', 'planet', 'climate', 'weather', 'waters'],
  gives: { bodies: {
    from: ['life', 'planet', 'climate', 'weather', 'waters'],
    open: (take, universe) => import('./face').then(m => m.openBodies(take, universe)),
  } },
  verbs: [{
    name: 'bodies', calculates: true, words: 'bases|grow|limits|kin|life|sheet|homes|builders|at [target] [seed]', inputs: 'action target? seed-or-individual?:integer age?:number:share x?:number y?:number z?:number cell?:number:m', example: 'bodies grow common-frog',
    actions: { bases: [0, 0], grow: [1, 2], limits: [1, 2], kin: [1, 2], life: [1, 2], sheet: [0, 2], homes: [1, 2], builders: [1, 2], at: [7, 7] },
    help: 'Grow a body and tell its bones, mass, laws and the media it lives in; its kin, its life, its homes, and what builders leave: grow ID [seed], kin RECORD [seed], life ID, sheet world-species|individuals|six-worlds|world-64, homes reef|wild-seas|wind-fed|giants-air|other-chemistry, builders ID, at SPECIES INDIVIDUAL AGE_SHARE X Y Z CELL_M --address ADDRESS',
    flags: { address: 'world address for at' },
    answer: async ask => {
      if (ask.args[0] === 'at') return (await import('./grow-verb')).growAt(ask);
      const { args: [action, target, seed], how, moment } = ask;
      const { isBodiesAction, runBodiesVerb } = await import('./inspect');
      if (!isBodiesAction(action)) return { ok: false, error: { kind: 'usage', say: 'No such action of bodies' } };
      const told = runBodiesVerb({ action, ...target && { target }, ...seed && { seed: +seed }, moment, imaginedLife: how.imagined > 0 });
      return told.ok ? told : { ok: false, error: { kind: 'usage', say: 'reason' in told.error ? told.error.reason : told.error.kind } };
    },
  }],
} satisfies Plug;
