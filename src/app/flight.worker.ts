import type { FlatEdits } from '../engine/flat-rows';
import type { BitmapFont, FlatSpace } from '../engine/flat-scene';
import type { Delivery, Preparation } from '../session/flight-load';
import type { Route } from '../session/universe-flight';
import { openCatalogue } from '../universe/catalogue';
import { prepareFlight } from './flight-frames';
import { flightMarks } from './flight-marks';
import type { Reading } from './flight-panel';
import { FlightScene } from './flight-scene';

export type FlightRequest = { width: number; height: number; fps: number; font: BitmapFont; live: boolean }
  | { index: number; previous?: Reading };

type Picture = Awaited<ReturnType<FlightScene['move']>> & {
  spaces: FlatSpace[]; edits: (FlatEdits | undefined)[]; workerMs: number;
};
export type FlightReply = Picture | { last: number; route: Route } | { error: string } | { marks: Uint32Array<ArrayBuffer> }
  | { progress: Preparation | Delivery };

const send = (data: FlightReply, transfer: Transferable[] = []) => self.postMessage(data, { transfer });
const now = () => performance.now();
let scene: FlightScene;

async function answer(data: FlightRequest) {
  if ('fps' in data) {
    const { live } = data;
    const batch = flightMarks(marks => send({ marks }, [marks.buffer]));
    const film = await prepareFlight(openCatalogue(), data.width, data.height, data.fps, 'Bare worker', now,
      batch.out, progress => { if (live) send({ progress }); });
    const web = batch.flush();
    if (!web) throw Error('Web not in yet');
    scene = new FlightScene(film, web, data.font, live);
    send({ last: film.last, route: film.route });
    return;
  }
  const start = now(), transfer: ArrayBuffer[] = [];
  const frame = await scene.move(data.index, data.previous);
  const edits = scene.out.take(transfer);
  send({ ...frame, spaces: scene.out.spaces, edits, workerMs: now() - start }, transfer);
}

self.onmessage = ({ data }: MessageEvent<FlightRequest>) => {
  void answer(data).catch(error => send({ error: String(error) }));
};
