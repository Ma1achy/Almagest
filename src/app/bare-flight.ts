import { FlatScene } from '../engine/flat-scene';
import { flightTime } from '../session/flight-label';
import type { RendererSession } from '../session/renderer-session';
import { GLYPHS } from '../ui/dots';
import type { FlightReply, FlightRequest } from './flight.worker';
import type { FlightRow } from './flight-scene';
import { readTexture } from './measure/offscreen';

async function picture(device: GPUDevice, texture: GPUTexture) {
  const { width, height, data } = await readTexture(device, texture);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return canvas.toDataURL('image/png').split(',')[1]!;
}

export function bareFlight(session: RendererSession, width: number, height: number, fps: number,
  progress?: (line: string) => void) {
  const { flat, device } = session.renderer;
  if (!flat || !device) throw Error('Choose Bare before starting the flight');
  const live = !!progress, { host, numbers } = flat, scene = new FlatScene();
  session.scriptedRafActive = !live;
  host.offscreen = !live || session.uncapped;
  host.catalogue.destroy();
  let failure: Error | undefined, last = -1, index = -1, row: FlightRow | undefined;
  let requestMs = 0, pageMs: number | null = null, chipMs: number | null = null;
  const api = {
    get last() { return last; },
    ready() {
      if (failure) throw failure;
      return last >= 0 && !flat.directing && (index < 0 || row?.frame === index);
    },
    move(frame: number) {
      if (!api.ready()) throw Error('Wait for the previous flight frame');
      if (!Number.isSafeInteger(frame) || frame < 0 || frame > last) throw RangeError('Choose a frame on the flight');
      const start = performance.now();
      const { framesPerSecond, p99Ms, worstMs } = numbers;
      const previous = row && { frame: row.frame, pageMs, chipMs: live ? host.time?.ms ?? null : chipMs,
        framesPerSecond: live ? framesPerSecond : 0, p99Ms, worstMs };
      flat.directing = true;
      index = frame;
      worker.postMessage({ index, previous } satisfies FlightRequest);
      requestMs = performance.now() - start;
    },
    async read() {
      if (live || !api.ready() || !host.latest || !row) throw Error('Wait for a complete film frame');
      const png = await picture(device, host.latest);
      return { png, row: { ...row, chipMs, pageMs, workerMs: numbers.workerMs } };
    },
    get row() { return row; },
  };
  let start: (value: typeof api) => void, reject: (error: Error) => void;
  const prepared = new Promise<typeof api>((yes, no) => { start = yes; reject = no; });
  const fail = (why: unknown) => {
    failure = new Error(String(why));
    flat.directing = false;
    numbers.error = failure.message;
    progress?.(failure.message);
    reject(failure);
  };
  const worker = flat.direct(() => new Worker(new URL('./flight.worker.ts', import.meta.url), { type: 'module' }), fail);
  const receive = async (data: FlightReply) => {
    if (failure) return;
    if ('error' in data) throw Error(data.error);
    if ('progress' in data) {
      const p = data.progress;
      progress?.([p.worker, 'part' in p ? p.part : 'Cell ' + p.cell.join(' ') + '   Galaxies ' + p.total,
        p.madeMs.toFixed(2) + ' ms'].join('   '));
      return;
    }
    if ('marks' in data) { host.catalogue.add(data.marks, scene.marks.stride); return; }
    if ('last' in data) { last = data.last; start(api); return; }
    const before = performance.now();
    if (data.row.frame !== index || !flat.directing) throw Error('Match the flight reply to the requested frame');
    scene.apply(data);
    host.catalogue.count = data.row.galaxies;
    Object.assign(numbers, { workerMs: data.workerMs, late: data.row.late, galaxies: data.row.galaxies,
      patches: data.row.patches, things: data.row.things, visited: data.row.cells });
    const done = flat.draw(scene, data.camera, data.frames, true, before);
    pageMs = numbers.pageMs = requestMs + performance.now() - before;
    const frame = host.stats.frame;
    if (!live) await Promise.all([done, host.time?.pending]);
    chipMs = host.time?.frame === frame ? host.time.ms : null;
    row = { ...data.row, chipMs, pageMs };
    row.lines[2] = flightTime(row);
    flat.directing = false;
    flat.onFree?.();
  };
  worker.onmessage = ({ data }: MessageEvent<FlightReply>) => { void receive(data).catch(fail); };
  worker.postMessage({ width, height, fps, font: GLYPHS, live } satisfies FlightRequest);
  return prepared;
}
