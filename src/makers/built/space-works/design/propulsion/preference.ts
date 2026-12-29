import type { SpaceDesignBase } from '../bases';
import { readBodyPath } from '../body-path';
import { driveForSpeed, type DriveKind, type DriveSpec } from './drives';

// source: drive and fuel tags from the craft records, ordered by the original workshop preferences.
const requests = new Map<string, readonly DriveKind[]>([
  ['anti', ['antimatter-pion']], ['pulse', ['nuclear-pulse']], ['nuclear', ['nuclear-thermal']],
  ['electric', ['solar-electric']], ['sail', ['solar-sail']], ['beam', ['laser-beam-sail']], ['bent', ['rule-bent']],
  ['fusion', ['fusion-torch', 'interstellar-fusion']],
]);
const fuels = new Map<string, DriveKind>([
  ['alcohol', 'alcohol-lox'], ['kero', 'kerosene-lox'], ['methane', 'methane-lox'],
  ['hydrogen', 'hydrogen-lox'], ['storable', 'storable-hypergolic'], ['solid', 'solid-grain'], ['nuclear', 'nuclear-thermal'],
]);

export function chooseDriveForBase(
  base: SpaceDesignBase, drives: readonly DriveSpec[], deltaVMps: number, primaryFuelTag: string | undefined,
): DriveSpec | undefined {
  const tag = readBodyPath(base.body, 'craft.drive');
  const request = typeof tag === 'string' ? requests.get(tag) : undefined;
  const fuel = primaryFuelTag === undefined ? undefined : fuels.get(primaryFuelTag);
  const { preferredDrives, preferBelowMps } = base.provisions;
  const order = request ?? (fuel ? [fuel] : preferBelowMps === undefined || deltaVMps <= preferBelowMps ? preferredDrives : []);
  for (const id of order) {
    const choice = drives.find(drive => drive.id === id);
    if (choice && (choice.preferBelowMps === undefined || deltaVMps <= choice.preferBelowMps)) return choice;
  }
  return driveForSpeed(drives, deltaVMps) ?? drives.find(drive => drive.propellantless);
}
