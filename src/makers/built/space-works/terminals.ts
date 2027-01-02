import { broken } from '../../../core/result';
import { placeParts, type PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { Vector3 } from '../../../universe/systems/record';
import { workAddress } from './address';
import type { SystemSpaceWorks } from './levels';
import { momentAfterYears } from './units';

export type SpaceTerminal = {
  readonly address: PlaceKey;
  readonly bodyId: string;
  readonly opened: Moment;
  readonly working: boolean;
} & (
  | { readonly kind: 'yard' | 'port'; readonly site: 'surface'; readonly direction: Vector3; readonly footprintRadiusM: number }
  | { readonly kind: 'yard' | 'dock'; readonly site: 'orbit'; readonly station: PlaceKey;
      readonly offsetM: Vector3; readonly boxM: Vector3; readonly fittings: number }
);

export function terminalsOf(works: SystemSpaceWorks): readonly SpaceTerminal[] {
  const terminals: SpaceTerminal[] = [];
  for (const slot of works.groundSlots) {
    if (slot.kind !== 'pad' && slot.kind !== 'yard') continue;
    terminals.push({ address: slot.address, kind: slot.kind === 'pad' ? 'port' : 'yard', site: 'surface',
      bodyId: slot.bodyId, opened: slot.foundedMoment, working: slot.activeAtMoment,
      direction: slot.dir, footprintRadiusM: slot.footprintRadiusM });
  }
  for (const { record, lifecycle } of works.stations) {
    if (lifecycle.stage === 'not-yet-begun') continue;
    const parent = placeParts(record.address);
    if (!parent.ok || !parent.value.body) broken('A station with terminals needs an addressed work');
    for (const part of lifecycle.activeParts) {
      if (part.kind !== 'yard' && part.kind !== 'dock') continue;
      terminals.push({ address: workAddress(works.systemAddress, parent.value.body, record.id + '/' + part.id),
        kind: part.kind, site: 'orbit', bodyId: record.placement.hostBodyId, station: record.address,
        opened: momentAfterYears(record.foundedMoment, part.addedAtYears), working: lifecycle.stage === 'kept',
        offsetM: part.offsetM, boxM: part.boxM, fittings: part.count });
    }
  }
  return terminals;
}
