import { describe, expect, it } from 'vitest';
import {
  decodeStateFromHash,
  encodeStateToHash,
  parseGalaxyState,
  snapshotViewportState,
} from '../../src/engine/export';
import { UniverseClock } from '../../src/universe/clock';
import { ALL_SCENARIOS } from '../../src/makers/galaxy/presets';
import { PRESETS } from '../../src/makers/galaxy/procedural';
import {
  defaultSessionState,
  encodeReadback,
  readbackUnits,
  RendererSession,
} from '../../src/session/renderer-session';

describe('readback units', () => {
  it('reports the physical grid or an explicit sampling request', () => {
    expect(readbackUnits(undefined, .25)).toEqual({ fluxUnit: 'nMgy/px', pixelScaleArcsec: .25, pixelScaleBasis: 'camera' });
    expect(readbackUnits({ pixelScaleArcsec: 0.099 })).toEqual({
      fluxUnit: 'nMgy/px',
      pixelScaleArcsec: 0.099,
      pixelScaleBasis: 'caller-declared',
    });
  });

  it.each([0, -0.4, Number.NaN, Number.POSITIVE_INFINITY])('rejects a declared scale of %s', (bad) => {
    expect(() => readbackUnits({ pixelScaleArcsec: bad })).toThrow(RangeError);
  });

  it('encodes planar float32 losslessly with its shape, stage and units', () => {
    const planar = Float32Array.from({ length: 3 * 2 * 4 }, (_, i) => i * 0.5 - 3);
    const enc = encodeReadback({
      planar, width: 4, height: 2, stage: 'raster', ...readbackUnits({ pixelScaleArcsec: 0.396 }),
    });
    expect(enc.shape).toEqual([3, 2, 4]);
    expect(enc.stage).toBe('raster');
    expect(enc.pixelScaleArcsec).toBe(0.396);
    const bytes = Uint8Array.from(atob(enc.b64), (c) => c.charCodeAt(0));
    expect(new Float32Array(bytes.buffer)).toEqual(planar);
  });
});

describe('opening one scene after another', () => {
  it('leaves nothing of the last one\'s lens nor of its deep field in the next', () => {
    const open = (...ids: string[]) => { const { params, camera, obs } = defaultSessionState(640, 480, 'spiral'), s = Object.create(RendererSession.prototype) as RendererSession; Object.assign(s, { params, camera, obs, clock: new UniverseClock(), scenarioSky: {}, renderer: {}, markDirty() {}, markModelDirty() {} }); for (const id of ids) s.applyPreset(id); return s.obs; };
    expect(open('lens_quad', 'lens_cluster', 'einstein_lens')).toEqual(open('einstein_lens')); expect(open('lens_cluster', 'spiral')).toEqual(open('spiral')); expect(open('sketch_lensed', 'layered_lensed_merger')).toEqual(open('layered_lensed_merger'));
  });
});

describe('default session state', () => {
  it('changes the resolved star tier without changing the field samples', () => {
    const { params } = defaultSessionState(640, 480, 'spiral');
    const session = Object.create(RendererSession.prototype) as RendererSession;
    Object.assign(session, { params, markModelDirty() {} });
    const expected = { ...params, qualityTier: 'laptop_32k' };
    session.applyQualityTier('laptop_32k');
    expect(params).toEqual(expected);
  });

  it('is the spiral scenario at the requested size with independent objects per call', () => {
    const a = defaultSessionState(640, 480, 'spiral');
    const b = defaultSessionState(640, 480, 'spiral');
    expect(a.camera.width).toBe(640);
    expect(a.camera.height).toBe(480);
    expect(a.obs.surveyPreset).toBe('hst_true_halpha');
    expect(a.params.qualityTier).toBe('desktop_96k');
    expect(a).toEqual(b);
    expect(a.params).not.toBe(b.params);
    expect(a.obs.bandIds).not.toBe(b.obs.bandIds);
  });

  it('has no Milky Way foreground in the default session or any preset', () => {
    const { params, obs } = defaultSessionState(640, 480, 'spiral');
    expect(obs).not.toHaveProperty('enableMilkyWayStars');
    for (const scenario of ALL_SCENARIOS) {
      expect(scenario.obsPatch, scenario.id).not.toHaveProperty('enableMilkyWayStars');
    }
    const sceneParams = [
      ['default session', params] as const,
      ...Object.entries(PRESETS),
      ...ALL_SCENARIOS.map((scenario) => [scenario.id, scenario.params] as const),
    ];
    for (const [name, preset] of sceneParams) {
      expect(preset.nFgStars, name).toBe(0);
      expect(preset, name).not.toHaveProperty('ovStar');
      expect(preset, name).not.toHaveProperty('ovStarDist');
      expect(preset, name).not.toHaveProperty('ovStarAngleDeg');
    }
  });

  it.each(['v2', 'v3', 'v4', 'v5'] as const)(
    'ignores removed foreground fields in saved %s scenes and links',
    (version) => {
      const defaults = defaultSessionState(640, 480, 'spiral');
      const state = {
        ...defaults,
        version: `galaxy-jepa-s0-${version}` as const,
        params: { ...defaults.params, nFgStars: 2 },
      };
      const saved = {
        ...state,
        params: { ...state.params, ovStar: 0.8, ovStarDist: 1.75, ovStarAngleDeg: 35 },
        obs: { ...state.obs, enableMilkyWayStars: true },
      };
      const restored = parseGalaxyState(JSON.stringify(saved));
      expect(restored.params).toMatchObject(state.params);
      expect(restored.obs).toEqual(state.obs);
      expect(restored.params).not.toHaveProperty('ovStar');
      expect(restored.params).not.toHaveProperty('ovStarDist');
      expect(restored.params).not.toHaveProperty('ovStarAngleDeg');
      expect(decodeStateFromHash(encodeStateToHash(saved))).toEqual(restored);
      expect(snapshotViewportState(saved, null)).toEqual(snapshotViewportState(state, null));
    },
  );
});
