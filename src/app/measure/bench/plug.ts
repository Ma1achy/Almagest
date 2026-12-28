import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'engine-proofs',
  name: 'Engine proofs',
  ticket: 'debug-proof',
  verbs: [{
    order: 43, name: 'proof', words: '[NAME]', inputs: 'name?', example: 'proof seam', options: ['out', 'within'],
    help: 'Run the engine proofs and report the evidence. Use proof list for names or proof seam for a single check.',
    answer: ({ page }) => page!('proof'),
  }],
} satisfies Plug;
