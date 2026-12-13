// One instrument system: every camera is a data record feeding the same
// stages. A literal camera or survey id, or a family prefix such as
// 'jwst_', inside a stage is a per-instrument branch; fold it into
// devices.json or surveys.json instead. The listed exceptions select a record
// or belong to the display transform, never to optics, detector or sky.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS, SURVEY_PRESETS } from '../../src/photometric/generated/config';

const STAGES = [
  'src/photometric/camera-optics.ts',
  'src/photometric/observe/psf.ts',
  'src/photometric/observe/detector.ts',
  'src/photometric/observe/exposure.ts',
  'src/photometric/observe/budget.ts',
  'src/photometric/observe/artefacts.ts',
  'src/photometric/gpu/telescope.ts',
  'src/photometric/lensing.ts',
  'src/photometric/renderer.ts',
  'src/shaders/photometric/telescope.wgsl',
  'src/shaders/photometric/auto-exposure-hist.wgsl',
  'src/shaders/photometric/sky-and-lensing/detector.wgsl',
  'src/shaders/photometric/sky-and-lensing/optics.wgsl',
  'src/shaders/photometric/sky-and-lensing/sky-layers.wgsl',
  'tools/generate-instruments.mjs',
];

// file -> exact source lines allowed to name a camera, with the reason.
const EXCEPTIONS: Record<string, Record<string, string>> = {
  'src/photometric/camera-optics.ts': {
    // resolveCameraPresetForState maps legacy view modes and spike flags to a record.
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
  'src/photometric/lensing.ts': {
    "    case 'galex':": 'view-mode enum label, not the survey id',
  },
  'src/photometric/renderer.ts': {
    // Film devices render through the virtual camera record.
    "        cameraPreset:'ideal_space',exposureProgram:undefined,apertureDiameterM:undefined,": 'record selection',
    // Default tone curve: the display transform (owned by the display pipeline).
    "    const idealLook = presetId === 'ideal_space' && !obs.tonemapMode && this.encoding === 'sdr';": 'display default',
    "      Number(obs.tonemapMode ? obs.tonemapMode === 'filmic_aces' : presetId === 'ideal_space');": 'display default',
    "    const aces = obs.tonemapMode ? obs.tonemapMode === 'filmic_aces' : preset === 'ideal_space';": 'display default',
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
      const found = readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
        .split('\n')
        .filter((line) => pattern.test(line) && !/^(\/\/|\/\*|\*)/.test(line.trimStart()))
        .filter((line) => !(line in allowed));
      expect(found).toEqual([]);
    });
  }
  it('lists no stale exceptions', () => {
    for (const [file, lines] of Object.entries(EXCEPTIONS)) {
      const text = readFileSync(new URL('../../' + file, import.meta.url), 'utf8').split('\n');
      for (const line of Object.keys(lines)) expect(text, file).toContain(line);
    }
  });
});
