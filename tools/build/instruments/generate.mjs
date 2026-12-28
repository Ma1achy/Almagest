import { readFileSync, writeFileSync } from 'node:fs';
import { integrate, readData, registry } from './instruments.mjs';

const { devices, bases, bandSettings } = readData('devices.json');
const { surveys, proposals } = readData('surveys.json');
const fields = Object.fromEntries(registry.instruments.map(i => [i.instrument_id, i.fields]));
const columns = {
  apertureDiameterM: 'aperture_diameter_m', centralObstructionRatio: 'central_obstruction_ratio',
  focalLengthM: 'focal_length_m', pixelSizeUm: 'pixel_size_um', seeingFwhmArcsec: 'seeing_median_arcsec',
  gainEPerAdu: 'gain_e_per_adu', readNoiseElectrons: 'read_noise_e', fullWellElectrons: 'full_well_e',
  darkCurrentEPerSec: 'dark_current_e_per_s', exposureTimeSec: 'exposure_time_s',
};
const flatten = ({optics, detector, exposure}) => ({...optics, ...detector, ...exposure});
const defaults = flatten(bases.ideal_space);
const cameras = {};
for (const [presetId, {instrument, telescope, base, channel, label, group, settings, relay}] of Object.entries(devices)) {
  const camera = { ...defaults, ...flatten(bases[base]), presetId, label, group, instrument };
  if (instrument) {
    if (!fields[instrument]) throw Error(instrument);
    const spec = {...fields[telescope], ...fields[instrument]};
    // The Spitzer Telescope Handbook uses "obscuration" (Table 3.3).
    spec.central_obstruction_ratio ??= spec.central_obscuration_ratio;
    camera.enableRealisticOptics = true;
    const ref = registry.filters.find(f => f.instrument_id === instrument)?.research;
    for (const [key, name] of Object.entries(columns)) {
      let value = (spec[name] ?? ref?.[name])?.value;
      if (channel && typeof value === 'object')
        value = value[key === 'readNoiseElectrons' ? channel + '_effective_1000s' : channel];
      if (Array.isArray(value)) value = (value[0] + value[1]) / 2;
      if (typeof value === 'number') camera[key] = value;
    }
    // A relay changes the plate scale relative to the bare telescope.
    // Its pixel scale then sets the effective focal length.
    const scale = spec.pixel_scale_arcsec?.value ?? ref?.pixel_scale_arcsec?.value ?? ref?.map_pixel_scale_arcsec?.value;
    const pitch = channel ? scale[channel] : scale;
    if (typeof pitch === 'number' && (!spec.focal_length_m?.value || relay || settings?.pixelSizeUm))
      camera.focalLengthM = .206264806247 * (settings?.pixelSizeUm ?? camera.pixelSizeUm) / pitch;
    else if (typeof pitch === 'number' && !spec.pixel_size_um?.value)
      camera.pixelSizeUm = pitch * camera.focalLengthM / .206264806247;
    Object.assign(camera, settings);
    if (camera.detectorType !== 'ccd') camera.enableSaturationBleed = false;
  } else Object.assign(camera, settings);
  for (const key in defaults)
    if (camera[key] == null || Number.isNaN(camera[key])) throw Error(presetId + '.' + key);
  cameras[presetId] = camera;
}

// A camera-wide peak does not specify three QE values. Only use
// band-keyed efficiencies or numeric spectral samples within their span.
function detectorEfficiency(f, wavelengths) {
  const qe = fields[f.instrument_id]?.qe_peak;
  if (qe?.status !== 'verified' || typeof qe.value !== 'object' || !qe.value) return;
  const band = qe.value[f.id.split('.').at(-1)];
  if (typeof band === 'number') return band;
  const knots = Object.entries(qe.value).flatMap(([label, value]) => {
    const match = /^(\d+(?:\.\d+)?)(nm|um)$/.exec(label);
    return match && typeof value === 'number' ? [[Number(match[1]) / (match[2] === 'nm' ? 1000 : 1),value]] : [];
  }).sort(([a],[b])=>a-b);
  if (knots.length < 2 || wavelengths[0] < knots[0][0] || wavelengths.at(-1) > knots.at(-1)[0]) return;
  return wavelengths.reduce((sum, w) => {
    const i = knots.findIndex(([um], i) => i > 0 && um >= w);
    const [a, lo] = knots[i-1], [b, hi] = knots[i];
    return sum + lo + (hi-lo)*(w-a)/(b-a);
  },0) / wavelengths.length;
}

const bands = registry.filters.map(f => {
  const {weights, zeroPoint, psfWavelengthsUm} = integrate(f);
  const sky = f.research?.sky_background;
  const gain = f.research?.gain_e_per_adu;
  const gainEPerAdu = gain?.status === 'verified' && gain.unit === 'e-/ADU' &&
    typeof gain.value === 'number' ? gain.value : undefined;
  const skyMagArcsec2 = typeof sky?.value !== 'number' ? undefined :
    (sky.unit === 'AB mag/arcsec^2' || sky.unit.includes('SDSS asinh')) ? sky.value :
    sky.unit === 'MJy/sr' ? -2.5 * Math.log10(sky.value * 1e6 / 206265**2 / 3631) : undefined;
  return { id:f.id, svoFilterId:f.svo_id, instrument:f.instrument_id, throughputKind:f.throughput_kind,
    response:f.svo_detector_type === 'energy_counter' ? 'energy' : 'photon',
    effectiveWavelengthUm:f.lambda_eff_um, pivotWavelengthUm:f.lambda_pivot_um, zeroPoint,
    skyMagArcsec2, psfFwhmArcsec: typeof f.research?.psf_fwhm_arcsec?.value === "number" ? f.research.psf_fwhm_arcsec.value : undefined,
    qe: detectorEfficiency(f, psfWavelengthsUm), gainEPerAdu, ...bandSettings[f.id], psfWavelengthsUm, weights };
});
const byId = Object.fromEntries(bands.map(b => [b.id,b]));
const recipes = Object.fromEntries(registry.proposed_survey_presets.map(p => [p.id,p]));
const result = {};
for (const [id, { recipe: recipeId, ...style }] of Object.entries({...surveys, ...proposals})) {
  const recipe = recipes[recipeId ?? id];
  const camera = style.camera ?? Object.keys(devices).find(k => devices[k].instrument === recipe.instruments[0]);
  const bandIds = style.bandIds ?? recipe.rgb.map(channel => channel[0]);
  const wavelengthsUm = bandIds.map(key => byId[key].effectiveWavelengthUm);
  const channelMix = style.channelMix ?? (recipe?.rgb.some(row => row.length > 1)
    ? recipe.rgb.map((row,i) => row.map(bandId => ({
      bandId, weight:recipe.weights?.['RGB'[i]]?.[bandId] ?? 1 / row.length,
    }))) : undefined);
  const defaultSpikeMode = cameras[camera].spikeMode;
  result[id] = {displayWeightsRgb:[1,1,1], displayGain:.44, luptonQ:8,
    description:recipe?.composite, ...style, id, camera, bandIds, wavelengthsUm, channelMix, defaultSpikeMode,
    bandLabels:bandIds.map((band,i) => channelMix?.[i].map(t => t.bandId).join(' + ') ?? band)};
}

const json = value => JSON.stringify(value,null,2);
const union = keys => keys.map(key => JSON.stringify(key)).join(' | ');
function table(path, body) {
  const text = '// Generated by tools/build/instruments/generate.mjs from data/instruments\n' + body;
  if (process.argv.includes('--check')) {
    if (readFileSync(path, 'utf8') !== text) {
      console.error(`${path} differs from its source. Run npm run generate:instruments.`);
      process.exitCode = 1;
    }
  } else writeFileSync(path, text);
}

table('src/makers/cosmos/galaxy/spectrum/instrument-ids.gen.ts', `export type PhysicalCameraPresetId = ${union(Object.keys(cameras))};
export type SurveyPresetId = ${union([...Object.keys(result), 'custom_bands', 'custom_lambda'])};
`);

table('src/engine/run/config/physical-cameras.gen.ts', `import type { PhysicalCameraConfig } from './camera';
import type { PhysicalCameraPresetId } from '../../../makers/cosmos/galaxy/spectrum/instrument-ids.gen';

export const PHYSICAL_CAMERA_PRESETS: Record<PhysicalCameraPresetId, PhysicalCameraConfig> = ${json(cameras)};
`);

table('src/makers/cosmos/galaxy/spectrum/bands.gen.ts', `import type { RegisteredBandInfo } from './spectra';

export const REGISTERED_BANDS: readonly RegisteredBandInfo[] = [
${bands.map(b => '  ' + JSON.stringify(b) + ',').join('\n')}
];
`);

table('src/makers/cosmos/galaxy/spectrum/survey-presets.gen.ts', `import type { SurveyPresetId } from './instrument-ids.gen';
import type { SurveyPresetConfig } from './spectra';

export const SURVEY_PRESETS: Record<Exclude<SurveyPresetId, 'custom_lambda' | 'custom_bands'>, SurveyPresetConfig> = ${json(result)};
`);
