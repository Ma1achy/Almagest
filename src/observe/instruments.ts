import { magnitude, unit } from '../core/math/vec';
import { bandFromUm, photonEnergyErg, WATTS_PER_ERG_S, type SpectralBand } from '../core/physics/light/spectrum/bands';
import { failed, succeeded, unhandled } from '../core/result';
import type { Answer, Face, Spot, Take } from '../universe/address/faces';
import type { LightOf } from '../makers/shared/light/gives';
import type { CapturedPicture } from '../engine/render/camera/capture/meter';
import { listInstrumentRecords, resolveInstrumentRecord } from '../engine/render/camera/capture/presets';
import type { CaptureFault } from '../engine/render/camera/capture/input';
import { answer, area, type Gear } from './gear';
import type { CaptureRequest, Comparison, Counts, Exposed, Exposure, Instruments } from './gives';
import { STEP_NM, WAVES, spectrum, type Spectrum } from './light';
import { electrons, pixelSr, shares } from './measure';
import { directionalSky, planObservations } from './planner';
import { readDetector } from './readout';

const missingSky = ['Directional sky background', 'Field clipping', 'Peak charge per pixel'];
const wavelengthBins = WAVES.map(wavelengthNm => bandFromUm(
  (wavelengthNm - STEP_NM / 2) / 1000, (wavelengthNm + STEP_NM / 2) / 1000, `observe-${wavelengthNm}`,
));
const binPhotonDensity = (watts: number, band: SpectralBand) =>
  watts / (STEP_NM * photonEnergyErg(Math.sqrt(band.nuLoHz * band.nuHiHz)) * WATTS_PER_ERG_S);

function captureErrorToAnswer(error: CaptureFault): Answer<never> {
  switch (error.kind) {
    case 'invalid-picture':
      return failed({ kind: 'outside-law', law: 'linear light picture', says: error.why });
    case 'invalid-instrument':
      return failed({ kind: 'outside-law', law: 'instrument record', says: error.why });
    case 'outside-law':
      return failed(error);
    case 'part-not-in-yet':
      return failed(error);
    default:
      return unhandled(error);
  }
}

function surface(spot: Spot | undefined): Answer<Spot | undefined> {
  if (!spot) return succeeded(undefined);
  const length = magnitude(spot.direction);
  if (!(length > 0 && Number.isFinite(length) && Number.isFinite(spot.heightM ?? 0) &&
    (spot.heightM ?? 0) >= 0 && Number.isFinite(spot.cellM) && spot.cellM > 0)) {
    return failed({ kind: 'outside-law', law: 'observer', says: 'Use a finite outward direction, a nonnegative height and a positive cell size.' });
  }
  return succeeded({ ...spot, direction: unit(spot.direction, length) });
}

function checkGear(gear: Gear, exposureS: number): Answer<void> {
  const areaM2 = area(gear.optics);
  const response = answer(gear);
  if (!(Number.isFinite(areaM2) && areaM2 > 0 && gear.optics.apertureM > 0 &&
    (response.length === 1 || response.length === 3) && response.every(channel =>
      channel.length === WAVES.length && channel.every(value => value >= 0 && value <= 1)))) {
    return failed({ kind: 'outside-law', law: 'instrument', says: 'Use a positive collecting aperture and a detector response between zero and one for every wavelength bin.' });
  }
  if (!(exposureS > 0 && Number.isFinite(exposureS) && exposureS <= gear.longestS)) {
    return failed({ kind: 'outside-law', law: 'exposure', says: `Use an exposure above zero and at most ${gear.longestS} seconds.` });
  }
  return succeeded(undefined);
}

function spectra(light: LightOf, targets: readonly string[], spot?: Spot): Answer<readonly Spectrum[]> {
  const sources = targets.map(target => ({ target, photons: spectrum(() => 0), found: false }));
  const filter = { onlyAddresses: targets, includeEchoes: false };
  for (const [index, bin] of wavelengthBins.entries()) {
    if (!bin.ok) return failed({ kind: 'outside-law', law: 'wavelength bin', says: 'Use bins in the light face’s wavelength range.' });
    const reading = light.sources(bin.value, spot, undefined, filter);
    if (!reading.ok) return reading;
    const { strong, hidden, background } = reading.value;
    for (const entry of sources) {
      const match = (row: typeof strong[number]) => row.address === entry.target && !row.isEcho;
      const source = strong.find(match) ?? hidden.find(match);
      if (!source) {
        if (background.countMerged > 0) return failed({ kind: 'part-not-in-yet', what: `resolved spectrum of ${entry.target}` });
        continue;
      }
      if (!(source.irradianceWm2 >= 0 && Number.isFinite(source.irradianceWm2))) {
        return failed({ kind: 'outside-law', law: 'source irradiance', says: `Give ${entry.target} finite nonnegative irradiance in each wavelength bin.` });
      }
      entry.found = true;
      entry.photons[index] = binPhotonDensity(source.irradianceWm2, bin.value);
    }
  }
  const absent = sources.find(entry => !entry.found);
  if (absent) return failed({ kind: 'nothing-there', address: absent.target, what: 'resolved light source from this observer' });
  return succeeded(sources.map(entry => entry.photons));
}

function count(target: string, gear: Gear, exposureS: number, sourcePhotons: Spectrum): Answer<Counts> {
  const channelShares = shares(gear);
  const signalE = electrons(gear, sourcePhotons).reduce((sum, rate, index) => sum + rate * channelShares[index]!, 0) * exposureS;
  const collectingAreaM2 = area(gear.optics);
  const photons = sourcePhotons.reduce((sum, density) => sum + density, 0) * STEP_NM * collectingAreaM2 * exposureS;
  if (!Number.isFinite(photons) || !Number.isFinite(signalE)) {
    return failed({ kind: 'outside-law', law: 'source counts', says: 'Use a collecting area and exposure time with finite photon and electron counts.' });
  }
  return succeeded({ target, gear: gear.name, exposureS, photons, signalE, shotNoiseE: Math.sqrt(signalE), collectingAreaM2,
    wavelengthRangeNm: [WAVES[0]! - STEP_NM / 2, WAVES.at(-1)! + STEP_NM / 2], missing: missingSky });
}

function comparison(light: LightOf, { targets, gears, exposureS, spot }: Comparison): Answer<readonly Counts[]> {
  if (!targets.length || !gears.length) return failed({ kind: 'outside-law', law: 'comparison', says: 'Give at least one source and instrument.' });
  for (const gear of gears) {
    const valid = checkGear(gear, exposureS);
    if (!valid.ok) return valid;
  }
  const observer = surface(spot);
  if (!observer.ok) return observer;
  const lightAt = spectra(light, targets, observer.value);
  if (!lightAt.ok) return lightAt;
  const rows: Counts[] = [];
  for (const [index, source] of lightAt.value.entries()) for (const gear of gears) {
    const counts = count(targets[index]!, gear, exposureS, source);
    if (!counts.ok) return counts;
    rows.push(counts.value);
  }
  return succeeded(rows);
}

function exposure(light: LightOf, { target, gear, exposureS, spot, readout }: Exposure): Answer<Exposed> {
  const valid = checkGear(gear, exposureS);
  if (!valid.ok) return valid;
  if (!light.backgroundWm2Sr) return failed({ kind: 'part-not-in-yet', what: 'directional sky background' });
  if (!readout) return failed({ kind: 'part-not-in-yet', what: 'detector aperture and peak charge' });
  const observer = surface(spot);
  if (!observer.ok) return observer;
  const pixelSolidAngleSr = pixelSr(gear);
  const footprintSr = pixelSolidAngleSr * readout.channels.reduce((all, channel) => all + channel.pixels, 0);
  if (!(footprintSr > 0 && footprintSr <= 4 * Math.PI)) {
    return failed({ kind: 'outside-law', law: 'exposure footprint', says: 'Give an aperture covering a finite positive solid angle on the sky.' });
  }
  const source = spectra(light, [target], observer.value);
  if (!source.ok) return source;
  const sky = spectrum(() => 0);
  for (const [index, bin] of wavelengthBins.entries()) {
    if (!bin.ok) return failed({ kind: 'outside-law', law: 'wavelength bin', says: 'Use bins in the light face’s wavelength range.' });
    const radiance = light.backgroundWm2Sr(bin.value, target, footprintSr, observer.value);
    if (!radiance.ok) return radiance;
    if (!(radiance.value >= 0 && Number.isFinite(radiance.value))) {
      return failed({ kind: 'outside-law', law: 'sky radiance', says: 'Give finite nonnegative radiance in each wavelength bin.' });
    }
    sky[index] = binPhotonDensity(radiance.value, bin.value);
  }
  return readDetector(gear, exposureS, readout, source.value[0]!, sky);
}

export function instrumentFace(take: Take): Face<Instruments> {
  return { async of(asked) {
    const face = await take('light');
    if (!face.ok) return face;
    const light = await face.value.of(asked);
    if (!light.ok) return light;
    const compare = (request: Comparison) => comparison(light.value, request);
    const counts = ({ target, gear, exposureS, spot }: Exposure): Answer<Counts> => {
      const read = compare({ targets: [target], gears: [gear], exposureS, spot });
      return read.ok ? succeeded(read.value[0]!) : read;
    };
    const weather = async (spot: Spot) => {
      const valid = surface(spot);
      if (!valid.ok) return valid;
      const { weatherAboveTelescope } = await import('./weather');
      return weatherAboveTelescope(take, asked, valid.value!);
    };
    const capture = async (request: CaptureRequest): Promise<Answer<CapturedPicture>> => {
      const record = typeof request.instrument === 'string'
        ? resolveInstrumentRecord(request.instrument)
        : request.instrument;
      if (!record) {
        return failed({ kind: 'nothing-there', address: String(request.instrument), what: 'instrument record' });
      }
      let picture = request.picture;
      if (request.spot && !picture.atmosphere && record.mount.kind !== 'space') {
        const [{ atmosphereFromWeather }, cond] = await Promise.all([import('./weather'), weather(request.spot)]);
        if (!cond.ok) return cond;
        picture = { ...picture, atmosphere: atmosphereFromWeather(cond.value, picture.bands) };
      }
      const [{ validateLightPicture }, { validateInstrumentRecord }] = await Promise.all([
        import('../engine/render/camera/capture/input'),
        import('../engine/render/camera/capture/meter'),
      ]);
      const validPicture = validateLightPicture(picture);
      if (!validPicture.ok) return captureErrorToAnswer(validPicture.error);
      const validInstrument = validateInstrumentRecord(record);
      if (!validInstrument.ok) return captureErrorToAnswer(validInstrument.error);
      if (!request.options?.runPass) {
        return failed({ kind: 'part-not-in-yet', what: 'GPU camera pass' });
      }
      const captured = await request.options.runPass(picture, record, request.options);
      return captured.ok ? captured : captureErrorToAnswer(captured.error);
    };
    return succeeded({
      counts,
      compare,
      expose: request => exposure(light.value, request),
      capture,
      weather,
      sky: directionalSky,
      plan: planObservations,
      catalogue: listInstrumentRecords,
      nearbyStars: async (middlePc, radiusPc, most) => (await import('./scene')).sampleStarsFromTree(take, asked, middlePc, radiusPc, most),
    });
  } };
}
