import { Comings, type Shows } from '../../run/level/comings';
import type { Cell, Eye, WorldLevel } from './world';

export interface Passed { readonly level: string; readonly item: Cell; readonly radiusPx: number; readonly errorPx: number }

export class LevelPassing {
  private readonly comings = new Comings<Passed>();
  private address?: string;
  constructor(private readonly wake: () => void) {}

  get moving(): boolean { return this.comings.moving; }

  pass(chosen: ReadonlyMap<string, Passed>, { address, nowS }: Eye): readonly (readonly [one: Passed, shows: Shows])[] {
    const { comings } = this;
    if (this.address !== address) { comings.clear(); this.address = address; }
    const drawn = comings.drawn(chosen);
    comings.step(drawn, () => false, true, nowS!);
    if (comings.moving) this.wake();
    return Array.from(drawn, ([key, one]) => [one, comings.shows(key)] as const);
  }
}

export function passing(levels: Readonly<Record<string, WorldLevel<Cell>>>, passes: LevelPassing): Record<string, WorldLevel<Cell>> {
  return Object.fromEntries(Object.entries(levels).map(([name, level]) => [name, { ...level, passes }]));
}
