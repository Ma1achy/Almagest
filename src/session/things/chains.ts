import type { Planet } from '../../makers/land/planet-sites/living/record';

// source: kinds/land/planet/requests.ts, the globe of seed 1 A1 and what it opens, until a world of that kind has been watched
const FIRST_S = 5.7;
const kindOf = ({ water, pressure, tectonics }: Planet) => [water > 0, pressure > 0, !!tectonics].join();

export class WorldChains {
  private readonly learnt = new Map<string, number>();
  private readonly under = new Map<string, { kind: string; atS: number }>();

  waitS(planet: Planet): number { return this.learnt.get(kindOf(planet)) ?? FIRST_S; }

  began(key: string, planet: Planet, nowS: number): void { if (!this.under.has(key)) this.under.set(key, { kind: kindOf(planet), atS: nowS }); }

  stood(key: string, nowS: number): void {
    const one = this.under.get(key);
    if (!one) return;
    this.under.delete(key);
    const tookS = nowS - one.atS, before = this.learnt.get(one.kind);
    this.learnt.set(one.kind, before === undefined ? tookS : (before + tookS) / 2);
  }
}
