import { failed, succeeded, type Result } from '../../../../core/result';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { LAMP_LIMIT, type LampPacket } from '../../../../makers/shared/light/tree';

export function lampRows(packet: LampPacket): Result<Float32Array, LightFault> {
  if (packet.beams.length > LAMP_LIMIT)
    return failed({ kind: 'unphysical-parameter', parameter: 'lamp count', value: packet.beams.length,
      expected: 'Merge the weaker lights into the remaining sum before packing.' });
  const rows = new Float32Array(4 * (LAMP_LIMIT + 1));
  for (const [i, beam] of [packet.rest, ...packet.beams].entries()) {
    const { irradianceWm2, surfaceWm2, airWm2Sr, count } = beam;
    rows.set([irradianceWm2, surfaceWm2, airWm2Sr, count], 4 * i);
  }
  for (const value of rows) {
    if (!(Number.isFinite(value) && value >= 0))
      return failed({ kind: 'unphysical-parameter', parameter: 'lamp row', value,
        expected: 'Supply nonnegative light and counts that fit in a shader float.' });
  }
  return succeeded(rows);
}
