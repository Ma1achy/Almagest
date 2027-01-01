import { profileMs } from '../../../core/tape/profile';
import { broken } from '../../../core/result';
import { nextTurn } from '../../../core/workers/turn';
import { answerJobs, type answer, type CrewCall, type CrewReply, type CrewStep, type Paused, type Waiting } from '../jobs/crew';
import { arraysOf, Until, type JobSource, type Steps } from '../jobs/queue';

type Result = { reply: CrewReply | Paused; move: Transferable[] };

// source: OURS, a job that no one may put off still lets short work in after so long
const THROUGH_MS = 20;

export function slices(sources: readonly JobSource[], prepared?: Parameters<typeof answer>[1], nowMs = profileMs, tell: (news: Waiting) => void = () => {}) {
  const run = answerJobs(sources, prepared);
  const going = new Set<number>(), stopped = new Set<number>();
  const waiting = new Map<number, { work: Steps<object>; ms: number; sliceMs: number; through?: boolean }>();
  return async (call: CrewCall | CrewStep): Promise<Result | undefined> => {
    const { id } = call;
    try {
      let ms = 0, sliceMs = 0, through: boolean | undefined;
      let work: Steps<object> | undefined;
      if ('step' in call) {
        if (going.has(id)) { stopped.add(id); return; }
        const paused = waiting.get(id);
        if (!paused) broken('There is no paused job to resume');
        ({ work, ms, sliceMs, through } = paused);
        waiting.delete(id);
        if (call.step === 'drop') { await work.return({}); return; }
      } else {
        if (call.slices || call.through) {
          const job = sources.find(k => k.id === call.source)?.jobs?.[call.job];
          work = job?.steps?.(call.data);
          sliceMs = job?.sliceMs?.(call.data) ?? 0;
        }
        if (!work) return run(call);
      }
      if ('job' in call) through = call.through;
      let startMs = nowMs();
      const step = async () => {
        for (;;) {
          const made = work.next(), next = made instanceof Promise ? await made : made;
          if (next.done || !(next.value instanceof Until)) return next;
          const fromMs = nowMs();
          going.add(id);
          tell({ id, waits: true });
          await Promise.allSettled([next.value.end]);
          if (!through) going.delete(id);
          tell({ id, waits: false });
          startMs += nowMs() - fromMs;
          if (stopped.delete(id)) return;
        }
      };
      const dropped = async (): Promise<Result> => {
        going.delete(id);
        await work.return({});
        return { reply: { id, error: 'Work cancelled' }, move: [] };
      };
      let next = await step();
      while (next && !next.done && !next.value && sliceMs > 0 && nowMs() - startMs < sliceMs) next = await step();
      if (!next) return await dropped();
      ms += nowMs() - startMs;
      if (through) {
        going.add(id);
        while (!next.done && !next.value) {
          await nextTurn();
          if (stopped.delete(id)) return await dropped();
          startMs = nowMs();
          do {
            next = await step();
            if (!next) return await dropped();
          } while (!next.done && !next.value && nowMs() - startMs < (sliceMs || THROUGH_MS));
          ms += nowMs() - startMs;
        }
        going.delete(id);
        stopped.delete(id);
      }
      if (next.done) return { reply: { id, ms, made: next.value }, move: arraysOf(next.value) };
      waiting.set(id, { work, ms, sliceMs, through });
      return { reply: { id, paused: true, ...next.value && { part: next.value } }, move: [] };
    } catch (error) {
      going.delete(id);
      return { reply: { id, error: String(error) }, move: [] };
    }
  };
}
