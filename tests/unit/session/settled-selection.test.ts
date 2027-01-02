import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../src/core/result';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { FreeRows, MOST_ROOM_FRAMES, RowRoom, ROWS_A_FRAME_BYTES, roomForHeldRows } from '../../../src/engine/render/debug-picture/rows/places';
import { FlatScene } from '../../../src/engine/render/debug-picture/scene';
import type { BareAnswer, BareRequest } from '../../../src/engine/render/frame/choice';
import { BareRenderer, type Visit } from '../../../src/engine/render/frame/render.gpu';
import { DEBUG } from '../../../src/engine/run/config/debug-overlay';
import type { FlatBodies } from '../../../src/session/bodies';
import { OpenWorlds } from '../../../src/session/plug/worlds';
import { BareSelection } from '../../../src/session/selection';
import { flightFrames } from '../../../src/universe/time/scene-frames';
import { openWeb } from '../engine/render/web/open';

function scene() {
  const worlds = new OpenWorlds(), selection = new BareSelection(undefined, worlds, undefined, openWeb());
  const request = { camera: defaultCamera(90, 90), debug: DEBUG, frames: flightFrames(1), time: 0n, address: '', viewChanged: false };
  return { selection, request, draw: vi.spyOn(worlds, 'draw') };
}

it('restores the draw rows of a missed answer on the next still request', () => {
  const { selection, request, draw } = scene(), page = new FlatScene();
  let colour = 10;
  draw.mockImplementation(out => { out.triangle(0, [0, 0, 1], [0, 1, 1], [1, 0, 1], colour); });
  const ask = (rowsSeen: number, wake = false) => {
    const { result, transfer } = selection.answer({ ...request, rowsSeen, wake });
    return structuredClone(result, { transfer });
  };
  const first = ask(0);
  page.apply(first);
  expect(page.patches.words[3]).toBe(10);
  const seen = first.reading.selectionId!;
  colour = 11;
  const missed = ask(seen, true);
  expect(missed.edits[0]?.data[3]).toBe(11);
  expect(missed.reading.isWhole).toBe(false);
  const recovered = ask(seen);
  expect(recovered.reading.isWhole, 'an answer sent whole is counted').toBe(true);
  page.apply(recovered);
  expect(page.patches.count).toBe(3);
  expect(page.patches.words[3]).toBe(11);
  expect(ask(recovered.reading.selectionId!).edits.every(edit => edit === undefined)).toBe(true);
});

function stillPage(request: BareRequest, answer: (request: BareRequest) => BareAnswer) {
  const numbers = { pageMs: 9, requests: 0 }, freeRows = new FreeRows();
  const state = { numbers, gpu: {}, records: { changes: () => undefined },
    host: { picture: { needs: () => false }, light: { revision: 0 } }, scene: new FlatScene(),
    questions: {}, forecast: { next: () => [] }, lightPlace: { ask() {} }, rowsAhead: { waitingBytes: 0 }, freeRows,
    othersBytes: 0, nowS: 0, busy: false, answer: undefined as BareAnswer | undefined,
    start() {}, link: { send(data: BareRequest) { pending = data; return succeeded(undefined); } } };
  const page = Object.assign(Object.create(BareRenderer.prototype) as {
    ask(visit: Visit, frames: BareRequest['frames'], atMs: number): void;
  } & typeof state, state);
  const { camera, debug, address, time, frames } = request;
  const visit: Visit = { camera, debug, address, clock: { now: time }, flightFrames: () => frames };
  let pending: BareRequest | undefined;
  return {
    page,
    frame(frameMs: number, othersBytes: number) {
      page.nowS += frameMs / 1000;
      numbers.pageMs = frameMs;
      page.othersBytes = othersBytes;
      page.ask(visit, request.frames, page.nowS * 1000);
      freeRows.frame(othersBytes, 0, page.answer?.rowsHeld);
      if (pending) {
        page.answer = answer(pending);
        pending = undefined;
        page.busy = false;
      }
    },
  };
}

it('chooses a finished still view only once through changing time and uploads', () => {
  const { selection, request, draw } = scene();
  const { page, frame } = stillPage(request, request => selection.answer(request).result);
  for (let i = 0; i < 300; i++) frame(9 + i % 52, i % 11 * 1_000_000);
  expect(page.numbers.requests).toBe(1);
  expect(draw).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 300; i++) selection.answer({ ...request, frameMs: 9 + i % 52, othersBytes: i % 11 * 1_000_000 });
  expect(draw).toHaveBeenCalledTimes(1);
});

it('uses room freed between pictures until the held rows stand, then stays quiet', () => {
  const { selection, request, draw } = scene();
  const rowBytes = ROWS_A_FRAME_BYTES / 2;
  let room = new RowRoom(), count = 2, nowS = 0;
  selection.ground = {
    begin(_ahead, passing, frameMs, _volumeBytes, _places, othersBytes, freeRowsBytes) {
      const beforeS = nowS;
      nowS = passing?.nowS ?? 0;
      room = room.next(frameMs, othersBytes, freeRowsBytes, 1000 * (nowS - beforeS));
    },
    end() { if (count && room.take(rowBytes)) count--; },
    get rowsHeld() { return room.waiting({ count, needBytes: rowBytes }, nowS); },
    get rowsBytes() { return room.wholeBytes; },
    faults: [], level() { return { here: () => [], size: item => item.patch, children: () => [], flat() {} }; },
  } as Partial<FlatBodies> as FlatBodies;
  const { page, frame } = stillPage(request, request => selection.answer(request).result);
  const competingBytes = 2 * ROWS_A_FRAME_BYTES / 3;
  const next = () => frame(9, competingBytes);
  for (let i = 0; i < 3; i++) next();
  expect(page.numbers.requests).toBe(1);
  expect(page.answer?.rowsHeld?.count).toBe(2);
  next();
  expect(page.answer?.rowsHeld?.count).toBe(1);
  for (let i = 0; i < 2; i++) next();
  expect(page.numbers.requests).toBe(2);
  next();
  expect(page.answer?.rowsHeld).toBe(undefined);
  for (let i = 0; i < 100; i++) frame(9 + i % 52, i % 11 * 1_000_000);
  expect(page.numbers.requests).toBe(3);
  expect(draw).toHaveBeenCalledTimes(3);
});

it('can pay for mandatory rows out of spare upload room before asking for held rows', () => {
  const room = new RowRoom(0), free = new FreeRows();
  room.owe(MOST_ROOM_FRAMES * ROWS_A_FRAME_BYTES);
  const waiting = room.waiting({ count: 1, needBytes: ROWS_A_FRAME_BYTES / 2 }, 0)!;
  const fits = () => roomForHeldRows(waiting, 0, 16, 0, free.available(0));
  for (let i = 0; i < MOST_ROOM_FRAMES; i++) free.frame(0, 0, waiting);
  expect(fits()).toBe(false);
  for (let i = 0; i < MOST_ROOM_FRAMES; i++) free.frame(0, 0, waiting);
  expect(fits()).toBe(true);
});
