import type { Moment } from '../../../../universe/time/clock';

export const floorDiv = (a: bigint, b: bigint): bigint => {
  const q = a / b;
  return a < 0n && q * b !== a ? q - 1n : q;
};
const ceilDiv = (a: bigint, b: bigint): bigint => -floorDiv(-a, b);

export class DayGrid {
  constructor(readonly daySteps: bigint, readonly yearSteps: bigint) {}

  dayOf(time: Moment) { return floorDiv(time, this.daySteps); }
  firstDay(year: bigint) { return ceilDiv(year * this.yearSteps, this.daySteps); }
  daysIn(year: bigint) { return Number(this.firstDay(year + 1n) - this.firstDay(year)); }
  yearOfDay(day: bigint) { return floorDiv(day * this.daySteps, this.yearSteps); }
  yearOf(time: Moment) { return this.yearOfDay(this.dayOf(time)); }

  windowStart(window: bigint, parts: number): Moment {
    const count = BigInt(parts), day = floorDiv(window, count);
    return day * this.daySteps + (window - day * count) * this.daySteps / count;
  }
  windowOf(time: Moment, parts: number): bigint {
    const count = BigInt(parts), day = this.dayOf(time), into = time - day * this.daySteps;
    return day * count + ((into + 1n) * count - 1n) / this.daySteps;
  }
}
