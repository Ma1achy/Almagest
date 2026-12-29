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

export async function observeVerb({ args, flags, moment, take }: VerbAsk) {
  const [action, observer, targetText, gearText, time] = args;
  if (action === 'gear') return succeeded(Object.entries(GEAR).map(([id, gear]) => ({
    id, label: gear.name, apertureM: gear.optics.apertureM, areaM2: area(gear.optics), fieldDeg: fieldDeg(gear), longestS: gear.longestS,
  })));
  if ((action !== 'counts' && action !== 'exposure') || !observer || !placeParts(observer).ok || !targetText || !gearText || !time) {
    return misused('Give an observer address, target addresses, instrument names and exposure seconds.');
  }
  const targets = targetText.split(','), gears = gearText.split(',');
  if (!targets.every(target => placeParts(target).ok) || !gears.every(gearName)) {
    return misused('Give target addresses and instruments from observe gear.');
  }
  const up = flags['observe-up'], height = flags['observe-height'], cell = flags['observe-cell'];
  let spot: Spot | undefined;
  if (up !== undefined || cell !== undefined || height !== undefined) {
    const words = up?.split(',') ?? [];
    if (words.length !== 3 || words.some(word => !word.trim() || !Number.isFinite(Number(word))) || cell === undefined) {
      return misused('Give --observe-up as x,y,z and --observe-cell in metres.');
    }
    const [x, y, z] = words.map(Number);
    spot = { direction: [x!, y!, z!], heightM: height === undefined ? undefined : Number(height), cellM: Number(cell) };
  }
  const face = await take('instruments');
  if (!face.ok) return face;
  const at = await face.value.of({ address: observer, moment });
  if (!at.ok) return at;
  if (action === 'counts') {
    if (flags['observe-aperture'] !== undefined || flags['observe-detector-c'] !== undefined) return misused('Use detector aperture and temperature with observe exposure.');
    const counts = at.value.compare({ targets, gears: gears.map(gear => GEAR[gear]), exposureS: Number(time), spot });
    return counts.ok ? succeeded({ observer, moment, rows: counts.value }) : counts;
  }
  const readout = readoutFrom(flags);
  if (!readout.ok) return readout;
  const rows: (Exposed & { target: string; gear: string })[] = [];
  for (const target of targets) for (const gear of gears) {
    const request = { target, gear: GEAR[gear], exposureS: Number(time), spot, readout: readout.value };
    const exposed = at.value.expose(request);
    if (!exposed.ok) return exposed;
    rows.push({ target, gear, ...exposed.value });
  }
  return succeeded({ observer, moment, rows });
}
