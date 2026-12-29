import type { Plug } from '../../../session/plug/contract';
import type { MeasureRequest } from '../../../session/profile/measure';

export default {
  id: 'engine-proofs',
  name: 'Engine proofs',
  ticket: 'debug-proof',
  verbs: [{
    order: 43, name: 'proof', words: '[NAME]', inputs: 'name?', example: 'proof seam', options: ['out', 'within'],
    help: 'Run the engine proofs and report the evidence. Use proof list for names or proof seam for a single check.',
    answer: async (ask: MeasureRequest) => ask.measure ? (await ask.measure()).proof(ask)
      : { ok: false, error: { kind: 'usage', say: 'Open a visit before measuring' } },
  }],
} satisfies Plug;
