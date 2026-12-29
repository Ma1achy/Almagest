import type { StarfieldWorkerRequest, StarfieldWorkerResponse } from './points/starfield-worker';

// Prefetch is speculative. After one replay the synchronous octree can take
// over, so a broken cached worker script cannot stall the scene.
export class Prefetch {
  /** Restarts so far. */
  restarts = 0;
  private worker?: Worker;
  // Replayed into a restarted worker, one per message type.
  private contexts = new Map<StarfieldWorkerRequest['type'], StarfieldWorkerRequest>();
  private pending?: StarfieldWorkerRequest;
  private timer?: ReturnType<typeof setTimeout>;
  private restarted = false;

  constructor(
    private readonly ingest: (response: StarfieldWorkerResponse) => void,
    private readonly notice: (message: string) => void,
    /** Logs each restart (benchmark device events). */
    private readonly onRestart: (reason: string) => void = () => {},
    /** Memory is short: a restarted worker gets no copy of the catalogue. */
    private readonly pressured: () => boolean = () => false,
  ) {
    this.start();
  }

  get available() { return !!this.worker && !this.pending; }

  private start() {
    try {
      const worker = new Worker(new URL('./points/starfield-worker.ts', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage = ({data}: MessageEvent<StarfieldWorkerResponse>) => {
        if (worker !== this.worker || data.modelKey !== this.pending?.modelKey) return;
        clearTimeout(this.timer);
        this.pending = undefined;
        this.ingest(data);
      };
      worker.onerror = worker.onmessageerror = (event: Event) => {
        event.preventDefault();
        const message = (event as Partial<ErrorEvent>).message;
        if (worker === this.worker) this.restart(typeof message === 'string' && message ? message : 'worker error');
      };
      // A worker that died under memory pressure would only die again with
      // another clone of the catalogue: without it, the cone requests are
      // acknowledged empty and the main thread filters the stars itself.
      const replay = [...this.contexts.values()].filter(c => !(c.type === 'stellarData' && this.restarted && this.pressured()));
      for (const context of replay) worker.postMessage(context);
      if (this.pending) this.post(this.pending);
    } catch {
      this.restart('worker failed to start');
    }
  }

  restart(reason = 'restarted') {
    this.stop();
    this.restarts++;
    this.onRestart(reason);
    if (this.restarted) {
      this.notice('Star generation worker unavailable. Generating stars on the main thread instead.');
      return;
    }
    this.restarted = true;
    this.notice('Star generation worker interrupted. Retrying once.');
    this.start();
  }

  post(request: StarfieldWorkerRequest) {
    if (!this.worker) return;
    // Resident data does not answer, so it keeps any pending watchdog.
    if (request.type !== 'stellarData') clearTimeout(this.timer);
    if (request.type === 'setContext' || request.type === 'stellarData') {
      this.contexts.set(request.type, request);
      if (request.type === 'setContext') this.pending = undefined;
    } else {
      this.pending = request;
      this.timer = setTimeout(() => this.restart('no answer within 10 s'), 10000);
    }
    try { this.worker.postMessage(request); } catch { this.restart('message could not be sent'); }
  }

  stop() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
  }
}
