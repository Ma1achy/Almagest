import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { keepWork } from '../../../../src/engine/run/memory/shelf';
import { readStar } from '../../../../src/search/distance/service';
import { shareDraws, visitFor } from '../../../../src/search/distance/galaxy';
import type { DrawMessage } from '../../../../src/session/galaxy/draw';
import { NONE } from '../../../../src/universe/common';

it('sends a shared draw once and keeps the stellar budget under the exact date and galaxy', async () => {
  const seed = 1, galaxy = '10/35/-9/-16/0';
  const stored = new Map<string, object>();
  keepWork({ through: vi.fn(), share: vi.fn(), take: async name => stored.get(name),
    give: (name, data) => { stored.set(name, structuredClone(data)); } });
  const draw = { bright: new Float32Array([1]) };
  const supply = vi.fn(({ port }: DrawMessage) => {
    port.postMessage(succeeded(draw));
    port.close();
  });
  const close = shareDraws({ postMessage: supply } as unknown as Worker, seed, NONE);
  const sent: { id: number; prior?: number; draw?: unknown; root?: unknown }[] = [];
  const root = { positions: { atPc: new Float64Array(), extentPc: 0 }, rest: { count: 1, massSun: 1, lightLsunR: 1 } };
  const transfers: number[] = [];
  class Reader {
    onmessage!: (event: { data: unknown }) => void;
    postMessage(data: typeof sent[number] & { address: string; saveRoot: boolean }, transfer: ArrayBuffer[] = []) {
      transfers.push(transfer.length);
      sent.push(structuredClone(data, { transfer }));
      const answer = failed({ kind: 'nothing-there', address: data.address, what: 'star' });
      this.onmessage({ data: { id: data.id, answer, root: data.saveRoot ? root : undefined } });
    }
  }
  vi.stubGlobal('Worker', Reader);
  try {
    for (const moment of [0n, 0n, 1n]) {
      const reply = await readStar({ seed, how: NONE, address: galaxy + '>9/0/1/1/69', moment });
      expect(reply).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
    }
    expect(supply).toHaveBeenCalledTimes(1);
    expect(transfers).toEqual([1, 0, 0]);
    expect(sent[0]!.draw).toStrictEqual(draw);
    expect(sent[1]!.draw).toBeUndefined();
    expect(sent[1]!.prior).toEqual(sent[0]!.id);
    expect(sent[1]!.root).toStrictEqual(root);
    expect(sent[2]!.root).toBeUndefined();
    expect(stored.size).toBe(2);
  } finally { close(); keepWork(undefined); vi.unstubAllGlobals(); }
});

it('returns a named failure for outstanding requests when a visit closes', async () => {
  const close = shareDraws({ postMessage: vi.fn() } as unknown as Worker, 7, NONE);
  const pending = visitFor(7, NONE)!.hosts();
  close();
  expect(await pending).toMatchObject({ ok: false, error: { kind: 'not-loaded' } });
  expect(visitFor(7, NONE)).toBeUndefined();
});
