import { BoundedMap } from '../../../../core/memory/cache';
import { steps, window, type Moment } from '../../../../universe/time/clock';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Weather } from '../../../land/weather/gives';
import type { WeatherSample } from '../../../land/weather/sky/column';
import { BARE, hourOf, MEMORY, stepLying, type GroundHour, type Lying } from '../../../land/local-ground/effects/lying';
import { sightsOf, type Sight } from '../../../land/local-ground/effects/sights';

export const HOUR = steps(3600);
export const hourNumber = (moment: Moment): number => Number(window(moment, HOUR).number);
export const hourStart = (hour: number): Moment => BigInt(hour) * HOUR;

const BLOCK_H = 240, REMEMBERS_H = 720, CELL_M = 5000, KEPT_HOURS = 4096, KEPT_PLACES = 8;

export interface HourThere {
  readonly sample: WeatherSample;
  readonly sights: readonly Sight[];
}

export class PlaceHours {
  private readonly hours = new BoundedMap<number, HourThere | null>(KEPT_HOURS);
  private readonly grounds = new BoundedMap<number, { from: number; kept: Lying[]; fell: GroundHour[] }>(4);

  constructor(private readonly weather: Required<Pick<Weather, 'dated'>>, readonly direction: Vector3) {}

  at(hour: number): HourThere | null {
    return this.hours.getOrMake(hour, () => {
      const read = this.weather.dated({ direction: this.direction, cellM: CELL_M }, hourStart(hour));
      return read.ok ? { sample: read.value, sights: sightsOf(read.value) } : null;
    });
  }

  groundAt(hour: number): { lying: Lying; fell: readonly GroundHour[] } {
    const block = Math.floor(hour / BLOCK_H);
    const series = this.grounds.getOrMake(block, () => ({ from: block * BLOCK_H - REMEMBERS_H, kept: [], fell: [] }));
    while (series.from + series.kept.length <= hour) {
      const there = this.at(series.from + series.kept.length);
      const was = series.kept.at(-1) ?? BARE;
      if (there) series.fell.push(hourOf(there.sample));
      series.kept.push(there ? stepLying(was, series.fell.at(-1)!, MEMORY.soil) : was);
    }
    const index = hour - series.from;
    return { lying: series.kept[index]!, fell: series.fell.slice(0, index + 1) };
  }
}

export function placeHours(weather: Required<Pick<Weather, 'dated'>>): (direction: Vector3) => PlaceHours {
  const places = new BoundedMap<string, PlaceHours>(KEPT_PLACES);
  return direction => places.getOrMake(direction.map(x => x.toFixed(4)).join(), () => new PlaceHours(weather, direction));
}
