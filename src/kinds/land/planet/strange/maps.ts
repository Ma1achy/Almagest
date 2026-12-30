import type { Vector3 } from '../../../../core/math/vec';
import { metalFrostAltitudeM } from '../../../../makers/cosmos/strange/laws';
import type { StrangeWorldRecord } from '../../../../makers/cosmos/strange/record';
import { sampleShapeSpot, solveFigure } from '../../../../makers/cosmos/strange/shape';
import type { WorldMap } from '../maps/record';

export function strangeWorldMaps(record: StrangeWorldRecord): readonly WorldMap[] {
  const figure = solveFigure(record.shape);
  const frostAltM = metalFrostAltitudeM(record);
  const maxDepartureKm = Math.max(10, Math.abs(figure.axisXM - figure.axisZM) / 1000);

  const readSpot = (direction: Vector3) => {
    const spot = sampleShapeSpot(record, direction, figure);
    return spot.ok ? spot.value : null;
  };

  const maps: WorldMap[] = [
    {
      id: 'strange-shape',
      name: 'Shape departure',
      group: 'Body',
      unit: 'km',
      scale: { of: 'signed', most: maxDepartureKm },
      read(direction) {
        const spot = readSpot(direction);
        return spot ? (spot.radiusM - figure.meanRadiusM) / 1000 : 0;
      },
    },
    {
      id: 'strange-gravity',
      name: 'Effective gravity',
      group: 'Body',
      unit: 'm/s2',
      scale: { of: 'amount', low: 0.2, high: 20 },
      read(direction) {
        const spot = readSpot(direction);
        return spot ? spot.effectiveGravityMS2 : 0;
      },
    },
    {
      id: 'strange-plumb',
      name: 'Plumb tilt',
      group: 'Body',
      unit: 'deg',
      scale: { of: 'amount', low: 0, high: 15 },
      read(direction) {
        const spot = readSpot(direction);
        return spot ? spot.plumbTiltDeg : 0;
      },
    },
    {
      id: 'strange-pressure',
      name: 'Surface air pressure',
      group: 'Air',
      unit: 'bar',
      scale: { of: 'amount', low: 0, high: Math.max(2, (record.atmosphere.pressurePa / 1e5) * 2.5) },
      read(direction) {
        const spot = readSpot(direction);
        return spot ? spot.localPressurePa / 1e5 : 0;
      },
    },
  ];

  if (frostAltM !== null) {
    maps.push({
      id: 'strange-frost',
      name: 'Metal frost snowline',
      group: 'Ground',
      unit: 'm',
      scale: { of: 'signed', most: Math.max(500, record.surface.reliefM) },
      read(direction) {
        const spot = readSpot(direction);
        return spot ? spot.seaLevelOffsetM - frostAltM : -frostAltM;
      },
    });
  }

  return maps;
}
