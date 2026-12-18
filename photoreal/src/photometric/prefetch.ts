import type { LodWorkerRequest, LodWorkerResponse } from './lod-worker';

// Prefetch is speculative. After one replay the synchronous octree can take
// over, so a broken cached worker script cannot stall the scene.
export class Prefetch {
  private worker?: Worker;
  // Replayed into a restarted worker, one per message type.
  private contexts = new Map<LodWorkerRequest['type'], LodWorkerRequest>();
  private pending?: LodWorkerRequest;
  private timer?: ReturnType<typeof setTimeout>;
  private restarted = false;

  constructor(
    private readonly ingest: (response: LodWorkerResponse) => void,
    private readonly notice: (message: string) => void,
  ) {
    this.start();
  }

  get available() { return !!this.worker && !this.pending; }

  private start() {
    try {
      const worker = new Worker(new URL('./lod-worker.ts', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage = ({data}: MessageEvent<LodWorkerResponse>) => {
        if (worker !== this.worker || data.modelKey !== this.pending?.modelKey) return;
        clearTimeout(this.timer);
        this.pending = undefined;
        this.ingest(data);
      };
      worker.onerror = worker.onmessageerror = (event: Event) => {
        event.preventDefault();
        if (worker === this.worker) this.restart();
      };
      for (const context of this.contexts.values()) worker.postMessage(context);
      if (this.pending) this.post(this.pending);
    } catch {
      this.restart();
    }
  }

  restart() {
    this.stop();
    if (this.restarted) {
      this.notice('Star generation worker unavailable. Continuing with local generation.');
      return;
    }
    this.restarted = true;
    this.notice('Star generation worker interrupted. Retrying once.');
    this.start();
  }

  post(request: LodWorkerRequest) {
    if (!this.worker) return;
    // Resident data does not answer, so it keeps any pending watchdog.
    if (request.type !== 'stellarData') clearTimeout(this.timer);
    if (request.type === 'setContext' || request.type === 'stellarData') {
      this.contexts.set(request.type, request);
      if (request.type === 'setContext') this.pending = undefined;
    } else {
      this.pending = request;
      this.timer = setTimeout(() => this.restart(), 10000);
    }
    try { this.worker.postMessage(request); } catch { this.restart(); }
  }

  stop() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
  }
}
