import { succeeded, type Result } from '../../../../core/result';
import type { Inventory } from '../../../../universe/elements';
import type { MineralMix, TraceElements } from './catalogue';
import { placeMatter, type PlaceError, type PlaceQuery } from './place';
import type { IceState, OreSummary } from './soil-ores';
import type { WorldMineralProfile } from './world-profile';

export interface Resources {
  readonly rock: string;
  readonly minerals: MineralMix;
  readonly elements: Inventory;
  readonly traces: TraceElements;
  readonly ores: OreSummary;
  readonly ices: IceState;
}

export function resourcesAt(world: WorldMineralProfile, place: PlaceQuery): Result<Resources, PlaceError> {
  const found = placeMatter(world, place);
  if (!found.ok) return found;
  const { rock, minerals, elements, traces, ores, ices } = found.value;
  return succeeded({ rock, minerals, elements, traces, ores, ices });
}
