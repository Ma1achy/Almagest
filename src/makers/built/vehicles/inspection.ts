import { failed, succeeded } from '../../../core/result';
import type { PlaceAsked, Take } from '../../../universe/address/faces';

export async function inspectFittings(asked: PlaceAsked, take: Take) {
  const face = await take('vehicles');
  if (!face.ok) return face;
  const opened = await face.value.of(asked);
  if (!opened.ok) return opened;
  const reading = await opened.value.why(asked.address);
  if (!reading.ok) return reading;
  if (reading.value.kind === 'no-design') return failed({ kind: 'outside-law', law: 'vehicle design',
    says: reading.value.rejected.map(item => item.offer + ' — ' + item.reason.says).join(' ') });
  const { age, design } = reading.value;
  const { vehicle, offer } = design;
  if (!vehicle.fittings) return failed({ kind: 'part-not-in-yet', what: 'the fittings of this vehicle' });
  const { massKg, inputW, workW, heatW, contactPa, liftN, draughtM } = vehicle;
  return succeeded({ address: asked.address, offer, age, parts: vehicle.fittings,
    rated: { massKg, inputW, workW, heatW, contactPa, liftN, draughtM, lampInputW: vehicle.movement.lampInputW } });
}

export const thicknessField = {
  id: 'things.vehicleThickness', name: 'Remaining thickness', unit: 'm', scale: 'things', shape: 'body', family: 'generation',
  colour: 'linear', range: 'sample', finest: 'one vehicle', cost: 'one workshop and exposure history', state: 'used',
  source: 'Bearing material left after exposure, use and repairs', reads: ['vehicles'], faces: ['vehicles'],
  async from(asked: PlaceAsked, take: Take) {
    const inspected = await inspectFittings(asked, take);
    if (!inspected.ok) return inspected;
    return succeeded(() => inspected.value.age.bearingThicknessM);
  },
} as const;
