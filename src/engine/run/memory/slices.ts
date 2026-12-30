import { profileMs } from '../../../core/tape/profile';
import { broken } from '../../../core/result';
import { answerJobs, type answer, type CrewCall, type CrewReply, type CrewStep, type Paused } from '../jobs/crew';
import { arraysOf, type JobSource } from '../jobs/queue';

type Result = { reply: CrewReply | Paused; move: Transferable[] };

export function slices(sources: readonly JobSource[], prepared?: Parameters<typeof answer>[1], nowMs = profileMs) {
  const run = answerJobs(sources, prepared);
  const waiting = new Map<number, { work: Generator<void | object, object>; ms: number; sliceMs: number }>();
  return async (call: CrewCall | CrewStep): Promise<Result | undefined> => {
    const { id } = call;
    try {
      let ms = 0, sliceMs = 0;
      let work: Generator<void | object, object> | undefined;
      if ('step' in call) {
        const paused = waiting.get(id);
        if (!paused) broken('There is no paused job to resume');
        ({ work, ms, sliceMs } = paused);
        waiting.delete(id);
        if (call.step === 'drop') { work.return({}); return; }
      } else {
        if (call.slices) {
          const job = sources.find(k => k.id === call.source)?.jobs?.[call.job];
          work = job?.steps?.(call.data);
          sliceMs = job?.sliceMs?.(call.data) ?? 0;
        }
        if (!work) return run(call);
      }
      const startMs = nowMs();
      let next = work.next();
      while (!next.done && !next.value && sliceMs > 0 && nowMs() - startMs < sliceMs) next = work.next();
      ms += nowMs() - startMs;
      if (next.done) return { reply: { id, ms, made: next.value }, move: arraysOf(next.value) };
      waiting.set(id, { work, ms, sliceMs });
      return { reply: { id, paused: true, ...next.value && { part: next.value } }, move: [] };
    } catch (error) {
      return { reply: { id, error: String(error) }, move: [] };
    }
  };
}
