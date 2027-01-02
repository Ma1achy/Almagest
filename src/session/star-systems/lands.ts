import { BoundedMap } from '../../core/memory/cache';
import type { SurfaceRecipe, WorldLand } from '../../makers/land/planet-sites/living/gives';
import type { Answer, PlaceAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { DatedReading } from '../../universe/address/readings';
import type { Moment } from '../../universe/time/clock';
import { landDate } from '../../makers/land/planet-sites/living/land-date';

export type BodyLand = (id: string) => SurfaceRecipe | undefined;

export class DatedLands {
  private readonly bodies = new BoundedMap<string, DatedReading<WorldLand>>(128);

  constructor(private readonly read: (asked: PlaceAsked) => Promise<Answer<WorldLand>>, private readonly settled: (answer: Answer<WorldLand>) => void) {}

  in(system: string, now: Moment, report?: (answer: Answer<WorldLand> | undefined) => void): BodyLand | undefined {
    const parts = placeParts(system);
    if (!parts.ok || !parts.value.star) return;
    const { galaxy, star } = parts.value, moment = landDate(now);
    return body => {
      const address = placeKey({ galaxy, star, body });
      const land = this.bodies.getOrMake(address, () => new DatedReading()).at(moment, () => this.read({ address, moment }), this.settled);
      report?.(land);
      return land?.ok ? land.value.recipe : undefined;
    };
  }

  get late(): string[] { return [...this.bodies.entries()].filter(([, row]) => row.late).map(([address]) => 'land ' + address); }

  clear() {
    for (const row of this.bodies.values()) row.clear();
    this.bodies.clear();
  }
}
