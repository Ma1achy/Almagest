import { BoundedMap } from '../../../../core/memory/cache';
import { ageOf, PER_GYR } from '../../terrain/craters-law';
import { regolith, stoneLife } from '../../terrain/history/laws';
import { mix } from '../core';

const depths = new BoundedMap<number, number>(256);
function looseM(n1: number): number {
  let depth = depths.peek(n1);
  if (depth === undefined) depths.set(n1, depth = regolith(ageOf(n1) * 1e9, 1));
  return depth;
}

export class BlockCover {
  // source: Basilevsky et al. 2013, half of the blocks of 2 m and more are gone in some 40 to 80 million years
  readonly lastN1 = PER_GYR * stoneLife(2, 1) / 1e9;
  private age = 0;
  private plainAge = 0;
  private mare = 0;

  start(age: number) {
    this.age = age;
    this.mare = 0;
    return this;
  }

  flood(plainAge: number, mare: number) {
    this.plainAge = plainAge;
    this.mare = mare;
  }

  get soilM(): number {
    const depth = looseM(this.age);
    return this.mare > 0 ? mix(depth, looseM(this.plainAge), this.mare) : depth;
  }
}
