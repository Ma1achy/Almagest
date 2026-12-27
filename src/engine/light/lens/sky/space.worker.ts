import { spacePixels, type SpaceAsk, type SpaceTold } from './pixels';

const here = globalThis as unknown as { document?: unknown; postMessage?: (m: SpaceTold, t: Transferable[]) => void; onmessage?: (e: MessageEvent<SpaceAsk>) => void };
if (!here.document && typeof here.postMessage === 'function') here.onmessage = e => { const rays = spacePixels(e.data.view, e.data.ways); here.postMessage!({ id: e.data.id, rays }, rays ? [rays.buffer] : []); };
