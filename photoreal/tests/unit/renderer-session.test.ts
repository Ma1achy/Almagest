import { describe, expect, it } from 'vitest';
import {
  defaultSessionState,
  encodeReadback,
  readbackUnits,
} from '../../src/session/renderer-session';

describe('readback units', () => {
  it('declares a zoom-relative flux unit and leaves the angular scale unset unless the caller fixes it', () => {
    expect(readbackUnits()).toEqual({ fluxUnit: 'zoom-relative', pixelScaleArcsec: null, pixelScaleBasis: 'unset' });
    expect(readbackUnits({ pixelScaleArcsec: 0.099 })).toEqual({
      fluxUnit: 'zoom-relative',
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

describe('default session state', () => {
  it('is the spiral scenario at the requested size with independent objects per call', () => {
    const a = defaultSessionState(640, 480);
    const b = defaultSessionState(640, 480);
    expect(a.camera.width).toBe(640);
    expect(a.camera.height).toBe(480);
    expect(a.obs.surveyPreset).toBe('hst_true_halpha');
    expect(a.params.qualityTier).toBe('desktop_96k');
    expect(a).toEqual(b);
    expect(a.params).not.toBe(b.params);
    expect(a.obs.bandIds).not.toBe(b.obs.bandIds);
  });
});
