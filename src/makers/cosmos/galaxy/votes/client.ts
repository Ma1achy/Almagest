import { spawn } from '../../../../core/workers/spawn';
import type { Ask, VotedGalaxy } from './service';
import type { FromVotes, ToVotes } from './count.worker';

export interface VotesPort {
  postMessage(m: ToVotes): void;
  onmessage: ((e: { data: FromVotes }) => void) | null;
  terminate(): void;
}

const started = (failed: () => void): VotesPort => {
  const worker = spawn(
    'votes',
    () => new Worker(new URL('./count.worker.ts', import.meta.url), { type: 'module' }),
    failed,
  );
  let handler: ((e: { data: FromVotes }) => void) | null = null;
  return {
    postMessage: message => worker.postMessage(message),
    get onmessage() {
      return handler;
    },
    set onmessage(next: ((e: { data: FromVotes }) => void) | null) {
      handler = next;
      worker.onmessage = next ? event => next({ data: event.data as FromVotes }) : null;
    },
    terminate: () => worker.terminate(),
  };
};

export class VotesClient {
  private port: VotesPort | null = null;
  private next = 1;
  private waits = new Map<
    number,
    { yes(g: VotedGalaxy | null): void; no(e: Error): void; told(share: number): void }
  >();

  constructor(
    private readonly make: (failed: () => void) => VotesPort = started,
    private readonly url = () => new URL(`${import.meta.env.BASE_URL}votes/gz2.bin`, location.href).href,
  ) {}

  private broke() {
    this.port?.terminate();
    this.port = null;
    const all = [...this.waits.values()];
    this.waits.clear();
    for (const w of all) w.no(new Error('The worker for the votes stopped'));
  }

  private open() {
    const p = this.make(() => this.broke());
    p.onmessage = ({ data }) => {
      const w = this.waits.get(data.id);
      if (!w) return;
      if ('share' in data) {
        w.told(data.share);
        return;
      }
      this.waits.delete(data.id);
      if ('error' in data) w.no(new Error(data.error));
      else w.yes(data.galaxy);
    };
    return p;
  }

  ask(ask: Ask, told: (loadedShare: number) => void = () => {}): Promise<VotedGalaxy | null> {
    return new Promise((yes, no) => {
      const id = this.next++;
      this.waits.set(id, { yes, no, told });
      (this.port ??= this.open()).postMessage({ id, ask, url: this.url() });
    });
  }
}
