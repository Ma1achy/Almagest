import { universeFrame } from '../../core/frames';
import { openCatalogue, type Sky } from '../../universe/catalogue';
import { webMarks } from '../flight-load';
import { flightMarks } from '../flight-marks';
import { webRadiusMpc } from '../flight-web';
import { loadBall, type WebBall } from './web-load';

export interface WebRequest extends WebBall { seed: number }
export type WebMessage = { marks: Uint32Array<ArrayBuffer> } | { done: true } | { error: string };

// source: 12 frames at 144 Hz between partial web deliveries before a full 64 K chunk
const STREAM_SLICE_MS = 80;

let held: { seed: number; sky: Sky } | undefined;

export function streamBall(request: WebRequest, send: (message: WebMessage, transfer?: Transferable[]) => void) {
  if (held?.seed !== request.seed) held = { seed: request.seed, sky: openCatalogue({ seed: request.seed }) };
  const { sky } = held, root = universeFrame();
  const batch = flightMarks(marks => send({ marks }, [marks.buffer]));
  let sentMs = 0;
  loadBall(sky, request, webRadiusMpc, (_, rows) => {
    webMarks(batch.out, root, rows);
    const now = performance.now();
    if (now - sentMs >= STREAM_SLICE_MS) {
      batch.flush();
      sentMs = now;
    }
  });
  batch.flush();
  sky.forget(true);
  send({ done: true });
}

self.onmessage = ({ data }: MessageEvent<WebRequest>) => {
  try {
    streamBall(data, (message, transfer = []) => self.postMessage(message, { transfer }));
  } catch (error) {
    self.postMessage({ error: String(error) } satisfies WebMessage);
  }
};
