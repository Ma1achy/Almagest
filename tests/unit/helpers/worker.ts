import { vi } from 'vitest';

export interface FakeWorkerPort<Req = unknown, Res = unknown> {
  onmessage: ((event: { data: Res }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onmessageerror: ((event: unknown) => void) | null;
  postMessage(message: Req, move?: readonly Transferable[]): void;
  terminate(): void;
}

export function fakeWorkerClass<Req = unknown, Res = unknown>(
  onPost: (message: Req, worker: FakeWorkerPort<Req, Res>, url?: URL, move?: readonly Transferable[]) => void,
  onCreate?: (worker: FakeWorkerPort<Req, Res>, url?: URL) => void,
) {
  return class FakeWorker implements FakeWorkerPort<Req, Res> {
    onmessage: ((event: { data: Res }) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onmessageerror: ((event: unknown) => void) | null = null;
    readonly terminate = vi.fn();
    private readonly url?: URL;
    constructor(url?: URL) {
      this.url = url;
      onCreate?.(this, url);
    }
    postMessage(message: Req, move?: readonly Transferable[]) {
      onPost(message, this, this.url, move);
    }
  };
}

export function stubRecordingWorker<Req = unknown, Res = unknown>() {
  const sent: Req[] = [];
  let latest: FakeWorkerPort<Req, Res> | undefined;
  const WorkerClass = fakeWorkerClass<Req, Res>(
    (message) => { sent.push(structuredClone(message)); },
    (worker) => { latest = worker; },
  );
  vi.stubGlobal('Worker', WorkerClass);
  return {
    sent,
    deliver: (data: Res) => latest?.onmessage?.({ data }),
    latest: () => latest,
  };
}
