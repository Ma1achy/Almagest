import { FlatScene } from '../engine/flat-scene';
import { flightFrame } from '../session/flight-frame';
import { flightTime } from '../session/flight-label';
import type { RendererSession } from '../session/renderer-session';
import { universeFlight, type Route } from '../session/universe-flight';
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

/** A film waits for every frame. Live (`progress`), the page draws each eye of the path with the last answer it has, and asks for the newest eye alone. */
export function bareFlight(session: RendererSession, width: number, height: number, fps: number,
  progress?: (line: string) => void) {
  const { flat, device } = session.renderer;
  if (!flat || !device) throw Error('Choose Bare before starting the flight');
  const live = !!progress, { host, numbers } = flat, scene = new FlatScene();
  session.scriptedRafActive = !live;
  host.offscreen = !live || session.uncapped;
  host.catalogue.destroy();
  let failure: Error | undefined, last = -1, index = -1, row: FlightRow | undefined;
  let route: Route, path: ReturnType<typeof universeFlight>, asking = false, asked = -1, drawn = -1;
  let requestMs = 0, pageMs: number | null = null, chipMs: number | null = null;
  const reading = () => {
    const { framesPerSecond, p99Ms, worstMs } = numbers;
    return row && { frame: row.frame, pageMs, chipMs: live ? host.time?.ms ?? null : chipMs,
      framesPerSecond: live ? framesPerSecond : 0, p99Ms, worstMs };
  };
  const ask = () => {
    if (live && (asking || asked === index)) return;
    asking = true;
    asked = index;
    worker.postMessage({ index, previous: reading() } satisfies FlightRequest);
  };
  const show = (start: number) => {
    if (!row) return;
    const { camera, frames } = flightFrame(route, path.step(index), width, height);
    flat.draw(scene, camera, frames, true, start)?.catch(() => { /* the renderer hears it */ });
    drawn = index;
    pageMs = numbers.pageMs = performance.now() - start;
  };
  const api = {
    get last() { return last; },
    /** The last frame that was drawn; `row` is the last that was answered. */
    get drawn() { return drawn; },
    ready() {
      if (failure) throw failure;
      return last >= 0 && (live || !flat.directing && (index < 0 || row?.frame === index));
    },
    move(frame: number) {
      if (!api.ready()) throw Error('Wait for the previous flight frame');
      if (!Number.isSafeInteger(frame) || frame < 0 || frame > last) throw RangeError('Choose a frame on the flight');
      const start = performance.now();
      index = frame;
      if (live) { ask(); show(start); return; }
      flat.directing = true;
      ask();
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
    if ('last' in data) {
      ({ last, route } = data);
      if (live) path = universeFlight(route, fps);
      start(api);
      return;
    }
    const before = performance.now();
    if (data.row.frame !== asked || !live && !flat.directing) throw Error('Match the flight reply to the requested frame');
    scene.apply(data);
    if (data.web) host.catalogue.update(data.web, scene.marks.stride);
    else host.catalogue.count = data.row.galaxies;
    Object.assign(numbers, { workerMs: data.workerMs, late: data.row.late, galaxies: data.row.galaxies,
      standsFor: data.row.standsFor ?? data.row.galaxies, patches: data.row.patches, things: data.row.things, visited: data.row.cells });
    if (live) {
      asking = false;
      chipMs = host.time?.ms ?? null;
      row = { ...data.row, chipMs, pageMs: pageMs ?? 0 };
      row.lines[2] = flightTime(row);
      ask();
      if (row.frame === last) show(before);
      return;
    }
    const done = flat.draw(scene, data.camera, data.frames, true, before);
    pageMs = numbers.pageMs = requestMs + performance.now() - before;
    const frame = host.stats.frame;
    await Promise.all([done, host.time?.pending]);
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
