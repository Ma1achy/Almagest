import type { Plug } from '../../../session/plug/contract';

export default {
  id: 'late-frames',
  name: 'Late frames',
  ticket: 'debug-watch',
  verbs: [{
    order: 48, name: 'watch', example: 'watch --n 4', options: ['seconds', 'n', 'fields', 'out'],
    flags: { over: 'milliseconds' },
    help: 'Watch consecutive frames for five seconds or --n frames. Name the work and waits in each frame over the limit.',
    answer: ({ page }) => page!('watch'),
  }],
} satisfies Plug;
