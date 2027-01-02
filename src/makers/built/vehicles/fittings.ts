import { build } from '../kit/build';
import type { Fitting, Role } from '../kit/parts';
import type { VehicleSize } from './size';
import type { VehicleCauses } from './make';
import type { VehiclePart, VehiclePartKind } from './record';

const roles: Record<VehiclePartKind, Role> = {
  frame: 'frame', 'crew-place': 'place', 'load-place': 'store', controls: 'control', door: 'opening',
  lamp: 'lamp', sail: 'drive', screw: 'joint', drivetrain: 'joint', nozzle: 'joint', cabin: 'shell',
  wheel: 'support', leg: 'support', track: 'support', runner: 'support', hull: 'hull', 'pressure-hull': 'hull',
  wing: 'support', rotor: 'support', envelope: 'support', 'landing-leg': 'support',
};

export function carrierFittings(causes: VehicleCauses, parts: readonly VehiclePart[], size: VehicleSize, attachedKg: number,
  motor: Fitting, contactPa: number | undefined, burnerW: number) {
  const { craft, mission, support, drive } = causes;
  const { material, lampInputW } = craft;
  const fittings: Fitting[] = parts.map((part, index) => {
    const role = roles[part.kind];
    const isSupport = part.kind === support.kind;
    const clearance = (role === 'opening' || role === 'place') && part.widthM !== undefined && part.heightM !== undefined
      ? { widthM: part.widthM, heightM: part.heightM } : undefined;
    return {
      id: part.kind + '-' + index, role, count: part.count, shape: part, clearance,
      materialId: role === 'frame' ? material.id : undefined,
      support: isSupport ? support.kind : undefined,
      stress: isSupport && contactPa !== undefined ? { workingPa: contactPa, limitPa: material.allowableStressPa } : undefined,
      massKg: role === 'frame' ? size.frameKg : isSupport ? attachedKg : role === 'place' ? mission.crew.massKg
        : role === 'store' ? mission.cargoKg : undefined,
      needs: role === 'frame' ? { places: mission.occupants, passage: Number(mission.occupants > 0), shaftW: motor.gives.shaftW! }
        : role === 'lamp' ? { powerW: lampInputW } : role === 'shell' ? { powerW: craft.lifeSupport!.inputW } : {},
      gives: role === 'place' ? { places: part.count } : role === 'opening' ? { passage: part.count } : {},
    };
  });
  fittings.push({ ...motor, massKg: drive.dryKg }, { id: 'cooling', role: 'radiator', count: 1, needs: {}, gives: { heatW: drive.maxHeatW } });
  if (drive.storesKg > 0) fittings.push({ id: 'stores', role: 'store', count: 1, massKg: drive.storesKg, needs: {}, gives: {} });
  if (burnerW > 0) fittings.push({ id: 'burner', role: 'drive', count: 1, source: 'fire',
    needs: {}, gives: {}, rejectedW: burnerW });
  return build(fittings, { built: 0n, moment: 0n, body: mission.crew });
}
