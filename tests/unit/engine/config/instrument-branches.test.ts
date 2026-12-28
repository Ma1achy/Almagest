import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../src/engine/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../../../src/makers/galaxy/spectrum/survey-presets.gen';

const STAGES = [
  'src/engine/camera/optics.ts',
  'src/engine/camera/telescope/psf.ts',
  'src/engine/camera/telescope/pupil.ts',
  'src/engine/camera/telescope/transform.ts',
  'src/engine/camera/telescope/profile.ts',
  'src/engine/camera/telescope/spectrum.ts',
  'src/engine/camera/telescope/response.ts',
  'src/engine/camera/telescope/spikes.ts',
  'src/engine/camera/telescope/diffraction.ts',
  'src/engine/camera/telescope/blocks.ts',
  'src/engine/camera/observe/detector.ts',
  'src/engine/camera/meter/exposure.ts',
  'src/engine/camera/observe/budget.ts',
  'src/engine/camera/observe/artefacts.ts',
  'src/engine/light/lens/lensing.ts',
  'src/engine/camera/telescope/pass.wgsl',
  'src/engine/camera/telescope/convolution.wgsl',
  'src/engine/camera/telescope/meter.wgsl',
  'src/engine/camera/meter/bins.wgsl',
  'src/engine/camera/meter/auto-exposure-hist.wgsl',
  'tools/generate-instruments.mjs',
];

const EXCEPTIONS: Record<string, Record<string, string>> = {
  'src/engine/camera/optics.ts': {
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
  'src/engine/light/lens/lensing.ts': {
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
      const found = readFileSync(new URL("../../../../" + file, import.meta.url), 'utf8')
        .split('\n')
        .filter((line) => pattern.test(line) && !/^(\/\/|\/\*|\*)/.test(line.trimStart()))
        .filter((line) => !(line in allowed));
      expect(found).toEqual([]);
    });
  }
  it('lists no stale exceptions', () => {
    for (const [file, lines] of Object.entries(EXCEPTIONS)) {
      const text = readFileSync(new URL("../../../../" + file, import.meta.url), 'utf8').split('\n');
      for (const line of Object.keys(lines)) expect(text, file).toContain(line);
    }
  });
});
