import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { answerChipMemory, attachMemoryReader, detachMemoryReader } from '../../../../src/engine/render/memory/inspect';
import { defaultStoreBudget, MemoryLedger } from '../../../../src/engine/render/memory/ledger';
import memoryPlug from '../../../../src/engine/render/memory/plug';
import { nearBodies } from '../../../../src/session/star-systems/query/near';
import { sceneOrbits } from '../../../../src/session/star-systems/placement';
import { readRows } from '../../../../src/ui/agent/frames/values.dev';
import { pageRequest, pageWords } from '../../../../src/ui/agent/verbs.dev.mjs';
import { pageVerbs } from '../../../../src/ui/page/actions-verbs.dev';
import { making } from '../../../../src/ui/universe/making.dev';
import { parse } from '../../../../src/ui/verbs.mjs';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { mcp } from '../../../../tools/cli/mcp.mjs';
import { pageHost } from '../../../../tools/cli/remote.mjs';
import { start } from '../../../../tools/cli/session/driver.mjs';

describe('mended developer verbs and flags', () => {
  it('answers 0-arg stats and dispatches join-check in driver.mjs', async () => {
    const fakeHost = {
      on: 'twin',
      close() {},
      async run(request) {
        if (request.name === 'frame') return { numbers: { workerMs: 2.5, late: 0 }, errors: [] };
        throw Error('unexpected host verb ' + request.name);
      },
    };
    const visit = await start(parse(['open', '--on', 'twin']), fakeHost);
    try {
      const stats = await visit.run(parse(['stats']));
      expect(stats.metrics['numbers.workerMs']).toMatchObject({ n: 1, median: 2.5 });
      await expect(visit.run(parse(['join-check', '--base', 'nonexistent-ref-000000']))).rejects.not.toThrow(/part-not-in-yet/);
    } finally {
      await visit.close();
    }
  });

  it('keeps chip-memory on the main thread and aggregates multiple attached readers', () => {
    expect('calculates' in memoryPlug.verbs[0]).toBe(false);
    attachMemoryReader(undefined);
    const budget = { ...defaultStoreBudget(), totalBytes: 8192, instanceBytes: 4096 };
    const thingsLedger = new MemoryLedger(budget);
    const crowdsLedger = new MemoryLedger(budget);
    expect(thingsLedger.claim({ kind: 'instance', key: 'thing-a', owner: 'things', bytes: 256, frame: 1 }).ok).toBe(true);
    expect(crowdsLedger.claim({ kind: 'instance', key: 'crowd-b', owner: 'crowds', bytes: 512, frame: 2 }).ok).toBe(true);
    attachMemoryReader(thingsLedger);
    attachMemoryReader(crowdsLedger);
    try {
      const both = answerChipMemory({ args: ['owners'] });
      expect(both.ok).toBe(true);
      if (both.ok) {
        expect(both.value.totalBytes).toBe(768);
        expect(both.value.owners.map(row => row.owner)).toEqual(['crowds', 'things']);
      }
      detachMemoryReader(thingsLedger);
      const remaining = answerChipMemory({ args: ['owners'] });
      expect(remaining.ok).toBe(true);
      if (remaining.ok) {
        expect(remaining.value.totalBytes).toBe(512);
        expect(remaining.value.owners.map(row => row.owner)).toEqual(['crowds']);
      }
    } finally {
      attachMemoryReader(undefined);
    }
  });

  it('compares two numeric seeds through gen diff and reads/sets UTC dates through time date', async () => {
    const compared = await making(['diff', '1', '2'], {});
    expect(compared).toMatchObject({ a: '1', b: '2', same: false });

    const clock = new UniverseClock(0n);
    const session = {
      clock,
      held: false,
      changed: false,
      uncapped: false,
      gpu: { faults: {} },
      flat: { waiting: false, choosing: false, adapting: false, numbers: { late: 0, lightRounds: 0, lightLooksOwed: 0 }, answer: { reading: { late: [] } } },
      markDirty: vi.fn(),
    };
    const verbs = pageVerbs({
      placeOf: () => ({ address: null, frame: null, moment: '0', build: 'test', settings: {} }),
      withinS: () => 1,
      lateMs: () => 1000,
    });
    const readDate = await verbs.time(session, parse(['time', 'date']), { turn: async () => {} }, async () => ({}));
    expect(readDate.seconds).toBe(0);
    expect(readDate.date).toBe('2026-01-01T00:00:00.000Z');

    const moved = await verbs.time(session, parse(['time', 'date', '2026-01-02T00:00:00Z']), { turn: async () => {} }, async () => ({}));
    expect(moved.before).toBe(0);
    expect(moved.after).toBe(86400);
    expect(moved.date).toBe('2026-01-02T00:00:00.000Z');
  });

  it('decodes buffer rows using --as scalar types without dropping values', () => {
    const words = new Uint32Array([11, 22, 33, 44, 55, 66, 77, 88, 99, 100, 101, 102]);
    const decoded = readRows(words, 'Mark', 12, 0, 4, 1, 1, 'u32');
    expect(decoded).toEqual([
      { row: 0, value: 11 },
      { row: 1, value: 22 },
      { row: 2, value: 33 },
      { row: 3, value: 44 },
    ]);
  });

  it('computes surface distanceM and filters by kind and --distance in near', () => {
    const bodies = [
      { id: 'A', name: 'Host Star', kind: 'star', radius: 7e8 },
      { id: 'A1', name: 'Inner World', kind: 'planet', radius: 6e6 },
      { id: 'A2', name: 'Outer World', kind: 'planet', radius: 5e7 },
    ];
    const spherePositions = new Map([
      ['A', { position: [0, 0, 0], radiusM: 7e8 }],
      ['A1', { position: [1e10, 0, 0], radiusM: 6e6 }],
      ['A2', { position: [5e11, 0, 0], radiusM: 5e7 }],
    ]);
    const close = nearBodies({
      args: ['planet'],
      flags: { distance: '1e10' },
      bodies,
      moment: 0n,
      systemEyeM: [1e10 + 1e7, 0, 0],
      spherePositions,
    });
    expect(close.ok).toBe(true);
    if (close.ok) {
      expect(close.value).toEqual([{ id: 'A1', name: 'Inner World', kind: 'planet', distanceM: 4e6 }]);
    }

    const star = {
      id: 'A', name: 'Host', kind: 'star', make: 'star', about: null, orbit: null,
      mass: 2e30, radius: 7e8, temperature: 5800, day: 2e6, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 5800, air: 0,
    };
    const planets = Array.from({ length: 19 }, (_, i) => ({
      id: `A${i + 1}`, name: `World ${i + 1}`, kind: 'planet', make: 'rock', about: 'A',
      orbit: { a: (i + 1) * 5e10, e: 0, inc: 0, node: 0, peri: 0, phase: i * 0.3 },
      mass: 6e24, radius: 6e6, temperature: 280, day: 86400, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 280, air: 101325,
    }));
    const system = { spec: { seed: 42, mass: 1, age: 4.5, metals: 0 }, bodies: [star, ...planets], pairs: [], belts: [] };
    const orbits = sceneOrbits(system, 0n);
    const sixteenSpheres = new Map(system.bodies.slice(0, 16).map(body => [body.id, { position: orbits.positionM(body.id), radiusM: body.radius }]));
    const p19 = orbits.positionM('A19');
    const eyeNear19 = [p19[0] + 1e7, p19[1], p19[2]];

    const withSixteen = nearBodies({ args: [], flags: {}, bodies: system.bodies, system, moment: 0n, systemEyeM: eyeNear19, spherePositions: sixteenSpheres });
    expect(withSixteen.ok).toBe(true);
    if (withSixteen.ok) {
      expect(withSixteen.value).toHaveLength(20);
      expect(withSixteen.value[0]).toMatchObject({ id: 'A19' });
      expect(withSixteen.value[0].distanceM).toBeCloseTo(4e6, -1);
      for (const body of system.bodies.slice(16)) {
        const expected = Math.max(0, Math.hypot(...orbits.positionM(body.id).map((v, k) => v - eyeNear19[k])) - body.radius);
        expect(withSixteen.value.find(row => row.id === body.id).distanceM).toBeCloseTo(expected, -1);
      }
    }

    const fromOrbitsOnly = nearBodies({ args: [], flags: {}, bodies: system.bodies, system, moment: 0n, systemEyeM: eyeNear19 });
    expect(fromOrbitsOnly.ok).toBe(true);
    if (fromOrbitsOnly.ok) {
      expect(fromOrbitsOnly.value[0]).toMatchObject({ id: 'A19' });
      expect(fromOrbitsOnly.value[0].distanceM).toBeCloseTo(4e6, -1);
    }
  });

  it('forwards raw float format through pageWords and writes IEEE-754 float32 bytes for .f32', async () => {
    const expected = Float32Array.of(0.25, 0.5, 0.75, 1.0);
    const floatBase64 = Buffer.from(expected.buffer).toString('base64');
    const pngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    const outFloat = `.test-depth-${process.pid}.f32`;
    const outPng = `.test-depth-${process.pid}.png`;
    const seenWords = [];
    const askPage = words => {
      seenWords.push(words);
      const parsed = pageRequest(words);
      if (parsed.name === 'where') return { at: { build: 'test' }, value: {} };
      if (parsed.flags.format === 'f32') {
        return { at: { build: 'test' }, value: { name: 'depth', width: 2, height: 2, channels: 1, format: 'r32float', f32: floatBase64 } };
      }
      return { at: { build: 'test' }, value: { name: 'depth', width: 2, height: 2, png: pngBase64 } };
    };
    const host = await pageHost({
      async call(ask) {
        return askPage(pageWords(ask));
      },
      close() {},
    });
    try {
      const floatResult = await host.run(parse(['texture', 'read', 'depth', '--out', outFloat]));
      expect(seenWords.at(-1)).toContain('--format=f32');
      expect(seenWords.at(-1).some(word => word.startsWith('--out'))).toBe(false);
      expect(floatResult.out).toBe(outFloat);
      expect(floatResult.f32).toBeUndefined();
      const raw = readFileSync(outFloat);
      expect(raw.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
      expect(raw.byteLength).toBe(16);
      const floats = new Float32Array(raw.buffer, raw.byteOffset, 4);
      expect([...floats]).toEqual([0.25, 0.5, 0.75, 1.0]);

      const pngResult = await host.run(parse(['texture', 'read', 'depth', '--out', outPng]));
      expect(pngResult.out).toBe(outPng);
      expect(readFileSync(outPng).subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
    } finally {
      if (existsSync(outFloat)) unlinkSync(outFloat);
      if (existsSync(outPng)) unlinkSync(outPng);
    }

    const server = mcp({
      launch: async () => ({
        on: 'soft',
        close() {},
        async run(ask) {
          return askPage(pageWords(ask)).value;
        },
      }),
    });
    try {
      const send = (method, params, id) => server.request(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
      await send('initialize', { protocolVersion: '2025-06-18' }, 1);
      await server.request(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
      await send('tools/call', { name: 'open', arguments: { on: 'soft' } }, 2);
      const reply = (await send('tools/call', { name: 'do', arguments: { verb: 'texture', args: ['read', 'depth', '--format', 'f32'] } }, 3)).result.structuredContent;
      expect(reply.ok, reply.error).toBe(true);
      expect(reply.data.artifact.format).toBe('f32');
      expect(reply.data.artifact.bytes).toBe(16);
    } finally {
      await server.close();
    }
  });
});
