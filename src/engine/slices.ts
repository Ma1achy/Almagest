import { answerJobs, type answer, type CrewCall, type CrewReply, type CrewStep, type Paused } from './crew';
import { arraysOf, type JobSource } from './jobs';

type Result = { reply: CrewReply | Paused; move: Transferable[] };

/** `prepared`: what was made before the release, in place of the work. */
export function slices(sources: readonly JobSource[], prepared?: Parameters<typeof answer>[1]) {
  const run = answerJobs(sources, prepared);
  const waiting = new Map<number, Generator<void | object, object>>();
  return async (call: CrewCall | CrewStep): Promise<Result | undefined> => {
    const { id } = call;
    try {
      let work: Generator<void | object, object> | undefined;
      if ('step' in call) {
        work = waiting.get(id);
        if (!work) throw Error('There is no paused job to resume');
        waiting.delete(id);
        if (call.step === 'drop') { work.return({}); return; }
      } else {
        if (call.slices) work = sources.find(k => k.id === call.source)?.jobs?.[call.job]?.steps?.(call.data);
        if (!work) return run(call);
      }
      const next = work.next();
      if (next.done) return { reply: { id, made: next.value }, move: arraysOf(next.value) };
      waiting.set(id, work);
      return { reply: { id, paused: true, ...next.value && { part: next.value } }, move: [] };
    } catch (error) {
      return { reply: { id, error: String(error) }, move: [] };
    }
  };
}
