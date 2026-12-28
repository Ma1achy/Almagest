import { answering } from '../../core/spawn';
import { VoteService, type Ask, type VotedGalaxy } from './service';

export type ToVotes = { id: number; ask: Ask; url: string };
export type FromVotes = { id: number } & ({ share: number } | { galaxy: VotedGalaxy | null } | { error: string });
let service: VoteService | undefined, now = 0;
const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: FromVotes): void; onmessage: ((e: MessageEvent<ToVotes>) => void) | null };
if (here.WorkerGlobalScope) here.onmessage = answering<MessageEvent<ToVotes>>(async ({ data }) => {
  now = data.id; service ??= new VoteService(data.url, share => here.postMessage({ id: now, share }));
  const result = await service.answer(data.ask);
  here.postMessage(result.ok ? { id: data.id, galaxy: result.value } : { id: data.id, error: result.error.message });
});
