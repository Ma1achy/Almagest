import { pnTexels } from './map';
interface WorkerPost {
  onmessage: ((e: MessageEvent<{ job: number; id: number; n: number; m: number }>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
}
const isWorkerPost = (v: unknown): v is WorkerPost =>
  typeof v === 'object' && v !== null && 'postMessage' in v && typeof v.postMessage === 'function';
const scope: unknown = globalThis;
if (isWorkerPost(scope)) {
  scope.onmessage = e => {
    const { job, id, n, m } = e.data, map = pnTexels(id, n, m);
    scope.postMessage({ job, ...map }, [map.texels.buffer, map.coarse.buffer]);
  };
}
