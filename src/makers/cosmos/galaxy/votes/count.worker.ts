import { answering } from '../../../../core/workers/spawn';
import { VoteService, type Ask, type VotedGalaxy } from './service';

export type ToVotes = { id: number; ask: Ask; url: string };
export type FromVotes =
  | { id: number; share: number }
  | { id: number; galaxy: VotedGalaxy | null }
  | { id: number; error: string };

let service: VoteService | undefined;
let now = 0;

if ('WorkerGlobalScope' in globalThis) {
  self.onmessage = answering<MessageEvent<ToVotes>>(async ({ data }) => {
    now = data.id;
    service ??= new VoteService(data.url, share => {
      const reply: FromVotes = { id: now, share };
      self.postMessage(reply);
    });
    const result = await service.answer(data.ask);
    const reply: FromVotes = result.ok
      ? { id: data.id, galaxy: result.value }
      : { id: data.id, error: result.error.message };
    self.postMessage(reply);
  });
}
