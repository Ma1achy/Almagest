import type { Plug } from '../../../session/plug/contract';
import type { MeasureRequest } from '../../../session/profile/measure';

export default {
  id: 'late-frames',
  name: 'Late frames',
  ticket: 'debug-watch',
  verbs: [{
    order: 48, name: 'watch', example: 'watch --n 4', options: ['seconds', 'n', 'fields', 'out'],
    flags: { over: 'milliseconds' },
    help: 'Watch consecutive frames for five seconds or --n frames. Name the work and waits in each frame over the limit.',
    answer: async (ask: MeasureRequest) => ask.measure ? (await ask.measure()).watch(ask)
      : { ok: false, error: { kind: 'usage', say: 'Open a visit before measuring' } },
  }],
} satisfies Plug;
