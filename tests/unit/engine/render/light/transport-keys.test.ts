import { METERING_PATTERNS } from '../../../../../src/engine/render/camera/optics';
import { describe, expect, it } from 'vitest';
import { compileBandLut, displayStretch, transportKey } from '../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import type { ObsState } from '../../../../../src/makers/cosmos/galaxy/obs';

const DISPLAY: Partial<ObsState>[] = [
  { displayGainMult: 3.7 }, { luptonQ: 2 }, { whiteKelvin: 5000 }, { tonemapMode: 'agx' as ObsState['tonemapMode'] },
  { autoExposure: false }, ...METERING_PATTERNS.map(meteringMode => ({ meteringMode })), { exposureProgram: 'M' },
  { exposureGlide: false }, { displayGamut: 'display-p3' as ObsState['displayGamut'] }, { displayHeadroom: 4 },
  { preferHdrDisplay: true }, { pressShoulder: .3 }, { pressDetail: .7 }, { pressSaturation: 1.4 },
  { surveyStretch: true }, { motionBlurStrength: .5 },
];

describe('transport keys hold only physical inputs', () => {
  it('covers all four exposure patterns including spot metering', () => {
    expect(METERING_PATTERNS).toEqual(['matrix', 'centre', 'spot', 'highlight']);
  });

  for (const preset of ['hst_true_halpha', 'sdss_opt', 'jwst_nircam'] as const) {
    for (const patch of DISPLAY) {
      const name = patch.meteringMode ? 'meteringMode ' + patch.meteringMode : Object.keys(patch)[0]!;
      it(`${preset}: ${name} leaves the tables and their key unchanged`, () => {
        const base: ObsState = { ...makeDefaultObs(), surveyPreset: preset, presentMode: 1 };
        const moved: ObsState = { ...base, ...patch };
        expect(transportKey(moved)).toBe(transportKey(base));
        expect(Array.from(compileBandLut(moved).lut)).toEqual(Array.from(compileBandLut(base).lut));
      });
    }
  }

  it('still follows the display gain and stretch every frame', () => {
    const base: ObsState = { ...makeDefaultObs(), surveyPreset: 'hst_true_halpha', presentMode: 1 };
    expect(displayStretch({ ...base, displayGainMult: 2 }).displayGain).toBeCloseTo(2 * displayStretch(base).displayGain, 12);
    expect(displayStretch({ ...base, luptonQ: 3 }).luptonQ).toBe(3);
  });

  it('changes with a physical input', () => {
    const base = makeDefaultObs();
    expect(transportKey({ ...base, redshiftZ: base.redshiftZ + .01 })).not.toBe(transportKey(base));
    expect(transportKey({ ...base, bandIds: ['sdss.i', 'sdss.r', 'sdss.g'] })).not.toBe(transportKey(base));
  });
});
