import { VoteService, type Ask, type VotedGalaxy } from './service';

export type ToVotes = { id: number; ask: Ask; url: string };
export type FromVotes = { id: number } & ({ share: number } | { galaxy: VotedGalaxy | null } | { error: string });
let service: VoteService | undefined, now = 0;
const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: FromVotes): void; onmessage: ((e: MessageEvent<ToVotes>) => void) | null };
if (here.WorkerGlobalScope) here.onmessage = ({ data }) => {
  now = data.id; service ??= new VoteService(data.url, share => here.postMessage({ id: now, share }));
  service.answer(data.ask).then(galaxy => here.postMessage({ id: data.id, galaxy }), (e: unknown) => here.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) }));
};
