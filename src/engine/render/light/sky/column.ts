import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { AirField } from '../../../../universe/systems/air/gives';

export function columnPanel(air: AirField, address: string): Answer<{ lines: string[]; data: object }> {
  const result = air.at({ direction: [1, 0, 0], cellM: 100 });
  if (!result.ok) return result;
  const { pressurePa, temperatureK, scaleM, hazeOpticalDepth, dustOpticalDepth } = result.value;
  const lines = [address, 'Equator at zero longitude, 100 m cell',
    'Surface pressure   ' + pressurePa.toPrecision(5) + ' Pa',
    'Temperature        ' + temperatureK.toFixed(1) + ' K',
    'Scale height       ' + scaleM.toPrecision(4) + ' m',
    'Haze optical depth ' + hazeOpticalDepth.toPrecision(3),
    'Dust optical depth ' + dustOpticalDepth.toPrecision(3)];
  return succeeded({ lines, data: { address, pressurePa, temperatureK, scaleM, hazeOpticalDepth, dustOpticalDepth } });
}
