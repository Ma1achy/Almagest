import { afterEach, expect, it, vi } from 'vitest';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import type { BodyScene } from '../../src/photometric/body/scene';
import type { CameraState } from '../../src/core/camera';

const files = vi.hoisted(() => ({ writeFileSync: vi.fn(), appendFileSync: vi.fn() }));
vi.mock('node:fs', async original => ({ ...await original<typeof import('node:fs')>(), ...files }));
const { flightJob, startFlight, recordFlight } = await import('../../tools/proof/frames.mjs' as string);

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

function pageOf(bad = false) {
  let scene: BodyScene | undefined, camera: CameraState | undefined;
  const shot = vi.fn(), setScene = vi.fn(), setInstrument = vi.fn(), frameSeconds = vi.fn();
  const waitForGpuIdle = vi.fn();
  const session = {
    state: () => ({ params: { kpcPerUnit: MILKY_WAY_KPC_PER_UNIT }, camera }),
    setScene, setInstrument, frameSeconds, setBodies: (s: BodyScene) => { scene = s; }, setCamera: (c: CameraState) => { camera = c; },
    renderer: { waitForGpuIdle }, atRest: () => true,
    readout: () => ({ moment: String(scene?.time), failedPages: Number(bad), patchTotal: 6, frameId: camera?.place?.at.frame.id }),
  };
  const browser = { __galaxySession: session } as { __galaxySession: typeof session; __beforeFrames(s: typeof session): void };
  vi.stubGlobal('window', browser);
  startFlight();
  browser.__beforeFrames(session);
  vi.stubGlobal('__landReady', true);
  const page = {
    evaluate: (read: (x: unknown) => unknown, x?: unknown) => read(x),
    waitForFunction: (ready: (moment: string) => boolean, moment: string) => {
      if (!ready(moment) || ready('previous')) throw Error('Wrong clock');
    },
  };
  return { page, shot, session };
}

it('selects the shared guarded job and rejects shortcuts around probes', () => {
  expect(flightJob(['--fps=24', '--height=900'])).toEqual({ id: 'flight', width: 1920, height: 900, march: false, flight: { fps: 24 } });
  for (const option of ['--time=1', '--fps=0', '--width=7', '--skip-probe']) expect(() => flightJob([option])).toThrow();
});

it('steps every pose through the headless API and pairs each PNG with its settled row', async () => {
  const { page, shot, session } = pageOf();
  const count = await recordFlight(page, flightJob([]).flight, 1920, 1080, 'capture', shot);
  expect(count).toBe(361);
  expect(session.setScene).toHaveBeenCalledWith({ preset: 'milky_way' });
  expect(session.setInstrument).toHaveBeenCalledWith({ obs: expect.objectContaining({ shaderDebugMode: 7, presentMode: 1 }) });
  expect(session.frameSeconds).toHaveBeenCalledWith(1 / 30);
  expect(session.renderer.waitForGpuIdle).toHaveBeenCalledTimes(count);
  expect(shot).toHaveBeenCalledTimes(count);
  expect(files.writeFileSync).toHaveBeenCalledWith('capture/frames.jsonl', '');
  expect(files.appendFileSync).toHaveBeenCalledTimes(count);
  let last = -1n;
  files.appendFileSync.mock.calls.forEach(([file, text], i) => {
    expect(file).toBe('capture/frames.jsonl');
    expect(text.endsWith('\n')).toBe(true);
    expect(shot.mock.calls[i]![1]).toBe(`capture/${String(i).padStart(5, '0')}.png`);
    const row = JSON.parse(text);
    expect(row.frame).toBe(i);
    expect(BigInt(row.moment)).toBeGreaterThan(last);
    last = BigInt(row.moment);
    if (i === count - 1) expect(row).toMatchObject({ walkedM: 100, stage: 'walk', frameId: 'two-suns/world/ground' });
  });
});

it('traverses the probe without writing, and refuses a failed page before the first image', async () => {
  const probe = pageOf();
  const options = { fps: 30 };
  expect(await recordFlight(probe.page, options, 480, 270, null, probe.shot)).toBe(361);
  expect(probe.session.renderer.waitForGpuIdle).toHaveBeenCalledTimes(361);
  expect(probe.shot).not.toHaveBeenCalled();
  expect(files.writeFileSync).not.toHaveBeenCalled();
  const refused = pageOf(true);
  await expect(recordFlight(refused.page, options, 1920, 1080, 'capture', refused.shot)).rejects.toThrow('Incomplete flight frame 0');
  expect(refused.shot).not.toHaveBeenCalled();
  expect(files.appendFileSync).not.toHaveBeenCalled();
});
