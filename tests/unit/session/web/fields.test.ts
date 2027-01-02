import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { workerCrew, type CrewCall, type CrewNews, type CrewPort, type CrewStep } from '../../../../src/engine/run/jobs/crew';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import type { WebTileAsk } from '../../../../src/engine/simulate/web/work';
import { EndlessWeb, workedTiles } from '../../../../src/session/web/stream';
import { COARSEST } from '../../../../src/universe/address/field';
import { tileName } from '../../../../src/universe/rows';
import { FINEST } from '../../../../src/universe/web/tree';
import { standsPerOctant } from '../../../../src/universe/web/stands';
import { testRows } from '../../engine/simulate/web/tiles';
import { positionAt, universeFrame, type FramePosition } from '../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { facingRows, cameraQuaternionFromRows } from '../../../../src/engine/render/camera/flight/orientation';
import { designNamed } from '../../../../src/session/worlds/design/index';
import { simulateDeadlines } from '../../engine/run/jobs/turn';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const HANDS = 7, TILE_MS = 10, FIELD_MS = [290, 210, 145, 140], ROOM = 11;

function standing() {
  const { scene } = designNamed('kind-w-europa-ridges')!, { look, frame } = scene, camera = defaultCamera(1920, 1080);
  const frames = { scene: frame, known: [frame] };
  Object.assign(camera, { mode: 'fly', flyPos: [...look!.eye], place: { at: positionAt(frame, look!.eye), flyPos: [...look!.eye] }, flyQuat: cameraQuaternionFromRows(facingRows(look!.fwd, look!.up).flat()) });
  return { camera, frames };
}
it('makes few fields of the web again though seven hands share its tiles, and the nearest tiles first', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  simulateDeadlines();
  const made: string[] = [], came: number[] = [];
  const port = (): CrewPort => {
    const held = new Map<string, true>();
    let free = 0;
    const own: CrewPort = { terminate() {}, postMessage(message: CrewCall | CrewStep | CrewNews) {
      if (!('job' in message)) return;
      const { level, cell } = message.data as WebTileAsk;
      let ms = TILE_MS;
      for (let at = COARSEST; at <= Math.min(level, FINEST); at++) {
        const name = tileName({ level: at, cell: cell.map(c => Math.floor(c / 2 ** (level - at))) as [number, number, number] });
        if (!held.delete(name)) { ms += FIELD_MS[at - COARSEST]!; made.push(name); }
        held.set(name, true);
        if (held.size > ROOM) held.delete(held.keys().next().value!);
      }
      free = Math.max(free, performance.now()) + ms;
      setTimeout(() => {
        came.push(performance.now());
        own.onmessage!({ data: { id: message.id, ms, made: succeeded({ rows: testRows({ level, cell }, 1), places: new Float32Array(24 * standsPerOctant(level)) }) } } as MessageEvent);
      }, free - performance.now());
    } };
    setTimeout(() => own.onmessage!({ data: { id: 0, ready: true } } as MessageEvent));
    return own;
  };
  const jobs = new Jobs(workerCrew(port, HANDS));
  const web = new EndlessWeb(workedTiles(jobs, 1));
  const eye: FramePosition = { frame: universeFrame(), cell: [136, 219, 110], offset: [.5, .5, .5] };
  const start = performance.now(), seen = standing();
  for (let i = 0; i < 40000; i++) {
    web.look(eye, { seen });
    if (!web.coming) break;
    await vi.advanceTimersByTimeAsync(33);
  }
  const s = (n: number) => +((came[n - 1]! - start) / 1000).toFixed(1), different = new Set(made).size;
  console.log('tiles', came.length, 'fields', different, 'made', made.length, 'seconds to 7, 30, 93, 300, 1000, all', s(7), s(30), s(93), s(300), s(1000), s(came.length));
  expect(web.coming).toBe(0);
  // source: the queue of 99956b57c on the same clock made 7,513, and the 93 and 300 nearest came after 5.8 and 15.1 s
  expect(made.length).toBeLessThan(2.3 * different);
  expect(s(93)).toBeLessThan(6);
  expect(s(300)).toBeLessThan(12);
}, 400000);
