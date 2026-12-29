import type { Plug } from '../../../session/plug/contract';
import type { Waiting } from '../../../session/inquiry';

export default {
  id: 'work-queue', name: 'Work queue', ticket: '281',
  verbs: [{
    name: 'ahead', example: 'ahead', words: '',
    help: 'Read maker time in ms, bytes by level, hits, guesses used and lateness in pixel-seconds for this visit.',
    answer: async ask => {
      const { liveIn, inquired } = await import('../../../session/agent-tools/answer');
      const live = liveIn(ask);
      if (!live.ok) return live;
      const result = await inquired<Waiting>(live.value, { of: 'late' });
      if (!result.ok) return result;
      const ahead = result.value?.queue?.ahead;
      return ahead ? { ok: true, value: ahead }
        : { ok: false, error: { kind: 'part-not-in-yet', what: 'work queue for this picture' } };
    },
  }],
} satisfies Plug;
