import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { measurePage } from '../../../src/app/measure/page';
import { pixels } from '../../../src/app/measure/subject';
import { readTexture } from '../../../src/app/measure/offscreen';
import { SCENES } from '../../../src/app/measure/moves';

const rig = vi.hoisted(() => ({
  create: vi.fn(), load: vi.fn(), engine: vi.fn(), toy: vi.fn(), still: {},
}));
vi.mock('@engine/session/renderer-session', () => ({
  NO_FLY_INPUT: rig.still, RendererSession: { create: rig.create }, defaultSessionState: vi.fn(),
}));
vi.mock('@engine/app/bench/load-place', () => ({ loadUniversePlace: rig.load }));
vi.mock('../../../src/app/measure/page', () => ({ measurePage: vi.fn() }));
vi.mock('../../../src/app/measure/engine', () => ({ Engine: { open: rig.engine } }));
vi.mock('../../../src/app/measure/toy', () => ({ Toy: { open: rig.toy } }));

afterEach(() => vi.unstubAllGlobals());

it('binds each measurement to the selected checkout and uses the same pixel reader for both subjects', async () => {
  expect(readFileSync('tools/measure/page.html', 'utf8')).toContain('src="./entry.ts"');
  await import('../../../tools/measure/entry');
  const [bench] = vi.mocked(measurePage).mock.calls[0]!;
  const canvas = {} as HTMLCanvasElement;
  await bench.open('toy', canvas, 320, 180);
  expect(rig.toy).toHaveBeenCalledWith(canvas, pixels);
  expect(rig.create).not.toHaveBeenCalled();

  vi.stubGlobal('location', { search: '?bare=1' });
  const session = {};
  rig.create.mockResolvedValue(session);
  await bench.open('engine', canvas, 320, 180);
  expect(rig.create).toHaveBeenCalledWith(canvas, expect.any(Function), undefined, expect.objectContaining({ bare: true }));
  const [measured, target, instrument] = rig.engine.mock.calls[0]!;
  expect(measured).toBe(session);
  expect(target).toBe(canvas);
  expect(instrument).toMatchObject({ pixels, readTexture, still: rig.still });
  await instrument.load(SCENES[0]);
  expect(rig.load).toHaveBeenCalledWith(session, SCENES[0]);
});
