import { failed, succeeded, type Result } from '../core/result';
import type { VerbAsk, VerbFault } from '../session/plug/contract';
import type { Spot } from '../universe/address/faces';
import { placeParts } from '../universe/address/place-key';
import { area, fieldDeg, GEAR, type GearName } from './gear';
import type { Exposed, Readout } from './gives';

const gearName = (name: string): name is GearName => Object.hasOwn(GEAR, name);
const misused = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

function readoutFrom(flags: VerbAsk['flags']): Result<Readout | undefined, VerbFault> {
  const aperture = flags['observe-aperture'], temperature = flags['observe-detector-c'];
  if (aperture === undefined && temperature === undefined) return succeeded(undefined);
  const channels = aperture?.split(',').map(channel => channel.split(':'));
  if (!channels || channels.some(row => row.length !== 3 || row.some(value => !value.trim() || !Number.isFinite(Number(value)))) ||
    temperature !== undefined && (!temperature.trim() || !Number.isFinite(Number(temperature)))) {
    return misused('Give --observe-aperture as pixels:source-share:peak-share for each channel and an optional detector temperature.');
  }
  return succeeded({ channels: channels.map(row => ({ pixels: Number(row[0]), sourceShare: Number(row[1]), peakShare: Number(row[2]) })),
    detectorC: temperature === undefined ? undefined : Number(temperature) });
}

function spotFrom(flags: VerbAsk['flags']): Result<Spot | undefined, VerbFault> {
  const up = flags['observe-up'], height = flags['observe-height'], cell = flags['observe-cell'];
  if (up === undefined && cell === undefined && height === undefined) return succeeded(undefined);
  const words = up?.split(',') ?? [];
  if (words.length !== 3 || words.some(word => !word.trim() || !Number.isFinite(Number(word))) || cell === undefined) {
    return misused('Give --observe-up as x,y,z and --observe-cell in metres.');
  }
  const [x, y, z] = words.map(Number);
  return succeeded({ direction: [x!, y!, z!], heightM: height === undefined ? undefined : Number(height), cellM: Number(cell) });
}

export async function observeVerb({ args, flags, moment, address, seed, take }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action, first, second, third, fourth] = args;
  if (action === 'gear') {
    return succeeded(Object.entries(GEAR).map(([id, gear]) => ({
      id, label: gear.name, apertureM: gear.optics.apertureM, areaM2: area(gear.optics), fieldDeg: fieldDeg(gear), longestS: gear.longestS,
    })));
  }
  if (action === 'presets') {
    const { listInstrumentRecords } = await import('../engine/render/camera/capture/presets');
    return succeeded(listInstrumentRecords());
  }
  if (action === 'sky') {
    const altDeg = first !== undefined ? Number(first) : 60;
    const azDeg = second !== undefined ? Number(second) : 0;
    const sunAltDeg = third !== undefined ? Number(third) : -25;
    const heightM = flags['observe-height'] !== undefined ? Number(flags['observe-height']) : 0;
    if (![altDeg, azDeg, sunAltDeg, heightM].every(Number.isFinite)) {
      return misused('Give altitude, azimuth and sun altitude in degrees.');
    }
    const { directionalSky } = await import('./planner');
    const sky = directionalSky({ altDeg, azDeg, sunAltDeg, heightM });
    if (!sky.ok) return sky;
    const { spectrum: _ignored, ...summary } = sky.value;
    return succeeded(summary);
  }
  if (action === 'weather') {
    const place = first ?? address;
    if (!place || !placeParts(place).ok) return misused('Give an observing place address and --observe-up x,y,z --observe-cell m.');
    const spot = spotFrom(flags);
    if (!spot.ok) return spot;
    if (!spot.value) return misused('Give --observe-up x,y,z and --observe-cell in metres.');
    const { weatherAboveTelescope } = await import('./weather');
    return weatherAboveTelescope(take, { address: place, moment }, spot.value);
  }
  if (action === 'plan') {
    const gearId = first ?? 'newton';
    const seconds = second !== undefined ? Number(second) : 60;
    if (!gearName(gearId) || !(seconds > 0 && Number.isFinite(seconds))) {
      return misused('Give a gear name from observe gear and positive exposure seconds.');
    }
    const place = third ?? address;
    const spot = spotFrom(flags);
    if (!spot.ok) return spot;
    let weather;
    if (place && placeParts(place).ok && spot.value) {
      const { weatherAboveTelescope } = await import('./weather');
      const cond = await weatherAboveTelescope(take, { address: place, moment }, spot.value);
      if (cond.ok) weather = cond.value;
    }
    const sunAltDeg = flags['observe-sun-alt'] !== undefined ? Number(flags['observe-sun-alt']) : undefined;
    const { planObservations } = await import('./planner');
    return planObservations({ gear: GEAR[gearId], exposureS: seconds, weather, sunAltDeg });
  }
  if (action === 'capture') {
    const [{ resolveInstrumentRecord }, { summarizeCameraCapture }, { makeCalibratedField }] = await Promise.all([
      import('../engine/render/camera/capture/presets'),
      import('../engine/render/camera/capture/meter'),
      import('./scene'),
    ]);
    const instrumentId = first ?? 'hubble';
    const record = resolveInstrumentRecord(instrumentId);
    if (!record) return misused(`Unknown instrument '${instrumentId}'. Run observe presets to list instruments.`);
    const exposureS = second !== undefined ? Number(second) : record.exposure.exposureS;
    if (!(exposureS > 0 && Number.isFinite(exposureS))) return misused('Give positive exposure seconds.');
    const field = makeCalibratedField({
      width: 32,
      height: 32,
      pixelScaleArcsec: 1.0,
      skyMagArcsec2: 21.8,
      stars: [
        { id: 'bright', xPx: 16, yPx: 16, vMag: 8, bv: 0.4 },
        { id: 'red', xPx: 22, yPx: 12, vMag: 11, bv: 1.4 },
        { id: 'faint', xPx: 10, yPx: 20, vMag: 15, bv: 0.1 },
      ],
      nebula: { cxPx: 16, cyPx: 16, radiusPx: 5, peakMagArcsec2: 20.5 },
      seed,
    });
    const tuned = { ...record, exposure: { ...record.exposure, exposureS } };
    const captured = summarizeCameraCapture(field, tuned);
    if (!captured.ok) {
      return captured.error.kind === 'part-not-in-yet'
        ? failed(captured.error)
        : misused(captured.error.kind === 'outside-law' ? captured.error.says : captured.error.why);
    }
    return succeeded({
      instrumentId: captured.value.instrumentId,
      instrumentName: captured.value.instrumentName,
      width: captured.value.width,
      height: captured.value.height,
      metered: captured.value.metered,
      stats: captured.value.stats,
    });
  }

  const observer = first, targetText = second, gearText = third, time = fourth;
  if ((action !== 'counts' && action !== 'exposure') || !observer || !placeParts(observer).ok || !targetText || !gearText || !time) {
    return misused('Give an observer address, target addresses, instrument names and exposure seconds.');
  }
  const targets = targetText.split(','), gears = gearText.split(',');
  if (!targets.every(target => placeParts(target).ok) || !gears.every(gearName)) {
    return misused('Give target addresses and instruments from observe gear.');
  }
  const spot = spotFrom(flags);
  if (!spot.ok) return spot;
  const face = await take('instruments');
  if (!face.ok) return face;
  const at = await face.value.of({ address: observer, moment });
  if (!at.ok) return at;
  if (action === 'counts') {
    if (flags['observe-aperture'] !== undefined || flags['observe-detector-c'] !== undefined) return misused('Use detector aperture and temperature with observe exposure.');
    const counts = at.value.compare({ targets, gears: gears.map(gear => GEAR[gear]), exposureS: Number(time), spot: spot.value });
    return counts.ok ? succeeded({ observer, moment, rows: counts.value }) : counts;
  }
  const readout = readoutFrom(flags);
  if (!readout.ok) return readout;
  const rows: (Exposed & { target: string; gear: string })[] = [];
  for (const target of targets) for (const gear of gears) {
    const request = { target, gear: GEAR[gear], exposureS: Number(time), spot: spot.value, readout: readout.value };
    const exposed = at.value.expose(request);
    if (!exposed.ok) return exposed;
    rows.push({ target, gear, ...exposed.value });
  }
  return succeeded({ observer, moment, rows });
}
