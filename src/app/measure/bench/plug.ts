import type { Plug } from '../../../session/plug/contract';
import type { MeasureRequest } from '../../../session/profile/measure';

export default {
  id: 'engine-proofs',
  name: 'Engine proofs',
  ticket: 'debug-proof',
  verbs: [{
    order: 43, name: 'proof', words: '[NAME | bones [BONE...]]', inputs: 'name? bone?', actions: { bones: [0], '*': [0, 0] }, example: 'proof seam', options: ['out', 'within'],
    help: 'Run the engine proofs and report the evidence. Use proof list for names proof seam for a single check, or proof bones to try every system of the engine on this page: who asks it, and whether its answers hold to the law.',
    answer: async (ask: MeasureRequest) => ask.measure ? (await ask.measure()).proof(ask)
      : { ok: false, error: { kind: 'usage', say: 'Open a visit before measuring' } },
  }],
} satisfies Plug;
