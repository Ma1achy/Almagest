import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/run/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../../../../src/makers/cosmos/galaxy/spectrum/survey-presets.gen';

const STAGES = [
  'src/engine/render/camera/optics.ts',
  'src/engine/render/camera/telescope/optics/psf.ts',
  'src/engine/render/camera/telescope/optics/pupil.ts',
  'src/engine/render/camera/telescope/optics/transform.ts',
  'src/engine/render/camera/telescope/optics/profile.ts',
  'src/engine/render/camera/telescope/optics/spectrum.ts',
  'src/engine/render/camera/telescope/optics/response.ts',
  'src/engine/render/camera/telescope/optics/spikes.ts',
  'src/engine/render/camera/telescope/optics/diffraction.ts',
  'src/engine/render/camera/telescope/optics/blocks.ts',
  'src/engine/render/camera/observe/detector.ts',
  'src/engine/render/camera/meter/exposure.ts',
  'src/engine/render/camera/observe/budget.ts',
  'src/engine/render/camera/observe/artefacts.ts',
  'src/engine/render/light/lens/lensing.ts',
  'src/engine/render/camera/telescope/pass.wgsl',
  'src/engine/render/camera/telescope/convolution.wgsl',
  'src/engine/render/camera/telescope/meter.wgsl',
  'src/engine/render/camera/meter/bins.wgsl',
  'src/engine/render/camera/meter/auto-exposure-hist.wgsl',
  'tools/build/instruments/generate.mjs',
];

const EXCEPTIONS: Record<string, Record<string, string>> = {
  'src/engine/render/camera/optics.ts': {
    "        return 'sdss_2p5m';": 'record selection',
    "        return 'decals_decam';": 'record selection',
    "        return 'hst_acs';": 'record selection',
    "        return surveyPreset === 'jwst_miri' ? 'jwst_miri' : 'jwst_nircam';": 'record selection',
    "        return 'euclid_vis';": 'record selection',
    "        return 'roman_wfi';": 'record selection',
    "      case 'galex':": 'view-mode enum label, not the survey id',
    "        return 'galex_uv';": 'record selection',
    "    return 'ideal_space';": 'record selection',
    "    return surveyPreset === 'jwst_miri' ? 'jwst_miri' : 'jwst_nircam';": 'record selection',
    "    return 'roman_wfi';": 'record selection',
    "    return 'hst_acs';": 'record selection',
    "  if (spikeMode === 'clean') return 'ideal_space';": 'record selection',
    "    return 'jwst_nircam';": 'record selection',
    "    return 'euclid_vis';": 'record selection',
    "    return surveyPreset === 'galex_uv' ? 'galex_uv' : surveyPreset === 'sdss_opt' ? 'sdss_2p5m' : 'decals_decam';": 'record selection',
    "  return 'hst_acs';": 'record selection',
  },
  'src/engine/render/light/lens/lensing.ts': {
    "    case 'galex':": 'view-mode enum label, not the survey id',
  },
};

const ids = Object.keys(PHYSICAL_CAMERA_PRESETS);
const names = [...ids, ...Object.keys(SURVEY_PRESETS)];
const prefixes = [...new Set(names.map((id) => id.split('_')[0] + '_'))];
const pattern = new RegExp(`['"\`](${[...names, ...prefixes].join('|')})['"\`]`);

describe('instrument stages', () => {
  it('derive the camera list from the generated records', () => {
    expect(ids.length).toBeGreaterThan(20);
    expect(ids).toContain('hst_acs');
    expect(names).toContain('ps1_gri');
    expect(pattern.test("startsWith('jwst_')")).toBe(true);
  });
  for (const file of STAGES) {
    it(`${file} has no per-camera branches outside the listed exceptions`, () => {
      const allowed = EXCEPTIONS[file] ?? {};
      const found = readFileSync(new URL("../../../../../" + file, import.meta.url), 'utf8')
        .split('\n')
        .filter((line) => pattern.test(line) && !/^(\/\/|\/\*|\*)/.test(line.trimStart()))
        .filter((line) => !(line in allowed));
      expect(found).toEqual([]);
    });
  }
  it('lists no stale exceptions', () => {
    for (const [file, lines] of Object.entries(EXCEPTIONS)) {
      const text = readFileSync(new URL("../../../../../" + file, import.meta.url), 'utf8').split('\n');
      for (const line of Object.keys(lines)) expect(text, file).toContain(line);
    }
  });
});
