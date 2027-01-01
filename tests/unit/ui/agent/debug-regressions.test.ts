import { expect, it, vi } from 'vitest';
import type { BareSteer } from '../../../../src/app/flight/steer';
import { rampKey } from '../../../../src/app/views/page.dev';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import type { BareSession } from '../../../../src/session/index';
import { doctor } from '../../../../src/ui/agent/doctor.dev';
import { set } from '../../../../src/ui/agent/more.dev';
import { parse } from '../../../../src/ui/verbs.mjs';

it('reports one frame fault once and includes the worker fault for a missing frame', async () => {
  const session = {
    debug: { ...DEBUG },
    flat: {
      startup: {}, scene: new FlatScene(), numbers: { error: 'Frame rows failed' }, host: { stats: {}, picture: { states: () => ({}) }, scanLight() {} },
      askAside: async () => ({ ok: true, value: { late: [], coarse: [], caps: [], stages: [], refusals: [], refusalsDropped: 0, ground: [], over: 0, leftOut: 0, chosen: {} } }),
      answer: { reading: { eye: { address: '' }, faults: ['Frame rows failed'], late: [] } },
    },
    camera: { mode: 'orbit', width: 24, height: 24 }, gpu: { phase: 'ready', faults: {}, adapter: { info: { vendor: 'twin' } } }, clock: { now: 0n }, obs: {}, faces: async () => ({ cards: [], take: vi.fn() }),
  } as unknown as BareSession;
  expect((await doctor(session)).checks.find(check => check.of === 'errors')).toMatchObject({ says: '1: Frame rows failed' });
  session.flat!.answer = undefined;
  expect((await doctor(session)).checks.find(check => check.of === 'errors')).toMatchObject({ says: '1: Frame rows failed' });
});

it('refuses to change the inactive lens and leaves the current camera alone', () => {
  const halt = vi.fn(), steer = { halt } as unknown as BareSteer;
  const session = {
    camera: { mode: 'orbit', zoom: 2, fovYDeg: 55 }, markDirty: vi.fn(),
  } as unknown as BareSession;
  expect(() => set(session, steer, 'camera.fovYDeg', '40')).toThrow(/fly/);
  expect(session.camera.fovYDeg).toBe(55);
  expect(set(session, steer, 'camera.zoom', '3').after).toBe(3);
  session.camera.mode = 'fly';
  expect(() => set(session, steer, 'camera.zoom', '4')).toThrow(/orbit/);
  expect(session.camera.zoom).toBe(3);
  expect(set(session, steer, 'camera.fovYDeg', '40').after).toBe(40);
  expect(halt).toHaveBeenCalledTimes(2);
});

it('shows a useful key for a range without a colour ramp or a valid logarithm', () => {
  const height = { id: 'height', label: 'Height', range: [0, 10] as const };
  expect(rampKey(height)).toEqual([{ label: 'Nothing to measure here yet' }]);
  expect(rampKey({ ...height, colours: ['#20fa00'] })).toEqual([
    { label: '0 to 10', colour: '#20fa00' },
  ]);
  expect(rampKey({ ...height, logarithmic: true, colours: ['#000000', '#ffffff'] })).toEqual([
    { label: 'A logarithmic key needs positive values' },
  ]);
});

it('accepts a page picture flag before or after the verb and preserves an explicit page', () => {
  expect(parse(['--page', 'look', 'two-suns'])).toMatchObject({ name: 'look', args: ['two-suns'], flags: { page: true } });
  expect(parse(['--json', '--page', 'film', 'path.json'])).toMatchObject({ name: 'film', args: ['path.json'], flags: { page: true } });
  expect(parse(['--page', '--json', 'look', 'two-suns']).flags.page).toBe(true);
  expect(() => parse(['--page', '--json', 'open'])).toThrow(/Give --page a value/);
  expect(parse(['look', 'two-suns', '--page']).flags.page).toBe(true);
  expect(parse(['--page', 'local', 'look', 'two-suns']).flags.page).toBe('local');
  expect(parse(['--page=live', 'look', 'two-suns']).flags.page).toBe('live');
});
