import { describe, expect, it, vi } from 'vitest';
import { childFrame, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../../src/core/result';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { surfaceViews } from '../../../../../../src/engine/render/debug-picture/surface/views.dev';
import type { BareRequest } from '../../../../../../src/engine/render/frame/choice';
import type { WorldHost } from '../../../../../../src/engine/render/level/open-world';
import type { FrameReading } from '../../../../../../src/engine/render/level/world';
import { spectrumView } from '../../../../../../src/engine/render/light/sky/spectrum';
import { OpenWorlds } from '../../../../../../src/session/plug/worlds';
import type { Faces } from '../../../../../../src/universe/address/faces';
import { commonIn } from '../../../../../../src/universe/common';

const TEST_FONT = { '?': '###/#.#/###' };

function makeHost(faces: Partial<Faces>, wake = () => {}): WorldHost {
  return {
    seed: 1,
    how: commonIn({}),
    take: (async name => {
      const face = faces[name];
      if (!face) throw Error('unexpected face ' + String(name));
      return succeeded(face);
    }) as WorldHost['take'],
    cause: () => 0,
    wake,
  };
}

function groundSceneAndReading(address: string) {
  const frame = childFrame(universeFrame(), { id: address, kind: 'body', unitPc: 1e-6 });
  const out = new FlatScene(TEST_FONT);
  const space = out.space(frame);
  out.triangle(space, [0, 0, 1], [1, 0, 1], [0, 1, 1], 0xffffffff);
  const reading = {
    eye: { at: { frame, cell: [0, 0, 0], offset: [0, 0, 2] }, time: 0n },
    made: [{ address, level: 'ground', page: { radiusM: 6.37e6 }, ends: [out.patches.count, 0, 0, 0] }],
    choices: [{ distanceM: 100 }],
    late: [] as string[],
    faults: [] as string[],
  } as unknown as FrameReading;
  return { frame, out, reading };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe('miswired surface-marks and light/glow-sources views', () => {
  it('draws surface-marks/sound-sources and surface-marks/contacts when selected as views', async () => {
    const address = '10/0/0/0/0>11/0/0/0/1>A1>ground 0/0/0/0';
    const sound = {
      of: async () => succeeded({
        sources: () => succeeded([{ atM: [0, 0, 3.085677581e10] }]),
      }),
    };
    const contact = {
      of: async () => succeeded({
        sweep: () => succeeded({ atM: [0, 0, 3.085677581e10] }),
      }),
    };
    const worlds = new OpenWorlds({
      'surface-marks': surfaceViews(makeHost({ sound: sound as never, contact: contact as never })),
    });

    const soundRun = groundSceneAndReading(address);
    const soundRequest = {
      camera: { width: 320, height: 240 },
      frames: { known: [soundRun.frame] },
      address,
      time: 0n,
      debug: { system: 'surface-marks/sound-sources', markView: { surfaceFace: 'sound', layers: ['marks'] } },
    } as unknown as BareRequest;
    worlds.draw(soundRun.out, soundRequest, soundRun.reading);
    await flush();
    worlds.draw(soundRun.out, soundRequest, soundRun.reading);
    expect(soundRun.reading.faults).toEqual([]);
    expect(soundRun.out.marks.count).toBeGreaterThan(0);

    const contactRun = groundSceneAndReading(address);
    const contactRequest = {
      camera: { width: 320, height: 240 },
      frames: { known: [contactRun.frame] },
      address,
      time: 0n,
      debug: { system: 'surface-marks/contacts', markView: { surfaceFace: 'contact', layers: ['lines', 'marks'] } },
    } as unknown as BareRequest;
    worlds.draw(contactRun.out, contactRequest, contactRun.reading);
    await flush();
    worlds.draw(contactRun.out, contactRequest, contactRun.reading);
    expect(contactRun.reading.faults).toEqual([]);
    expect(contactRun.out.lines.count).toBeGreaterThan(0);
    expect(contactRun.out.marks.count).toBeGreaterThan(0);
  });

  it('draws emissive glow flux at the spot under the eye and draws nothing when no spot exists', async () => {
    const address = '10/0/0/0/0>11/0/0/0/1>A1';
    const root = universeFrame();
    const bodyFrame = childFrame(root, { id: address, kind: 'body', unitPc: 1e-6 });
    const groundFrame = childFrame(bodyFrame, { id: address + '/ground', kind: 'body', unitPc: 1e-6 });
    const gives = vi.fn(() => { throw Error('glow-sources must not fall through to readSpectrum'); });
    const glowAt = vi.fn(async (_spot: { readonly direction: readonly number[]; readonly cellM: number }) => succeeded({
      emitters: [{
        id: 'lava-vent',
        address: address + '>thing lava',
        label: 'Lava vent',
        source: 'Thermal lava vent',
        areaM2: 100,
        shape: { form: 'surface', normal: [0, 0, 1] },
        mechanisms: [{ kind: 'thermal', name: 'Basalt melt', temperatureK: 1350, emissivity: 0.9, source: 'Thermal radiation' }],
      }],
      systemEmitters: [],
      hotThings: [],
      notes: [],
    }));
    let woken = () => {};
    const done = new Promise<void>(resolve => { woken = resolve; });
    const world = spectrumView(makeHost({
      light: { of: async () => succeeded({ gives, glowAt, sources: gives, takes: gives, incident: gives, at: gives }) } as never,
    }, woken));
    const request = {
      address,
      time: 0n,
      camera: { mode: 'fly', flyPos: [0, -10, 0], width: 640, height: 480, fovYDeg: 55 },
      frames: { scene: groundFrame, known: [bodyFrame, groundFrame] },
      debug: { system: 'light/glow-sources' },
    } as unknown as BareRequest;
    world.begin!(request);
    await done;
    const rows: string[] = [];
    const scene = {
      triangle() {},
      textWidth: (text: string) => text.length * 6,
      text: (_: number, __: unknown, line: string) => { rows.push(line); },
    } as unknown as FlatScene;
    world.drawView!(scene, 'glow-sources', request);
    expect(glowAt).toHaveBeenCalledTimes(1);
    expect(glowAt.mock.calls[0]?.[0]).toMatchObject({ direction: [0, -1, 0] });
    expect(gives).not.toHaveBeenCalled();
    expect(rows.some(line => line.includes('Glowing sources') && line.includes('W/m2'))).toBe(true);
    expect(world.about!(address)).toMatchObject({ overlay: { viewId: 'glow-sources', emitterCount: 1 } });

    const noSpotRequest = {
      address: '10/0/0/0/0',
      time: 0n,
      camera: { mode: 'fly', flyPos: [0, 0, 10], width: 640, height: 480, fovYDeg: 55 },
      frames: { scene: root, known: [root] },
      debug: { system: 'light/glow-sources' },
    } as unknown as BareRequest;
    world.begin!(noSpotRequest);
    const emptyRows: string[] = [];
    let emptyTriangles = 0;
    const emptyScene = {
      triangle() { emptyTriangles++; },
      textWidth: (text: string) => text.length * 6,
      text: (_: number, __: unknown, line: string) => { emptyRows.push(line); },
    } as unknown as FlatScene;
    world.drawView!(emptyScene, 'glow-sources', noSpotRequest);
    expect(glowAt).toHaveBeenCalledTimes(1);
    expect(emptyRows).toEqual([]);
    expect(emptyTriangles).toBe(0);
    expect(world.faults?.some(line => line.includes('surface spot under the eye'))).toBe(true);
  });
});
