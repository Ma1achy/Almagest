import { describe, expect, it } from 'vitest';
import { blend } from '../../../../../src/makers/shared/records/design/blend';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import { draw } from '../../../../../src/makers/shared/records/draw';
import { movers, moverOf } from '../../../../../src/makers/shared/records/families/mover';
import type { DesignRecord } from '../../../../../src/makers/shared/records/form';
import { lend } from '../../../../../src/makers/shared/records/design/lend';
import { vary } from '../../../../../src/makers/shared/records/design/vary';
import type { Result } from '../../../../../src/core/result';
import { WAY_BASE_LIST, WAY_FIELD_SPECS, wayBase } from '../../../../../src/makers/built/ways/record';
import { inspectWays } from '../../../../../src/engine/simulate/ways/inspect.dev';
import { sure } from '../../built/ways/kit';

const bases = designs(), body = (made: Result<DesignRecord, { readonly kind: string }>) => moverOf(sure(made))!;

describe('bodies that move are records like all others', () => {
  it('each base lies in its bounds and holds its laws', () => {
    for (const base of WAY_BASE_LIST) {
      for (const law of movers.laws) expect(law.judge(base, base), `${base.id}: ${law.name}`).toEqual({ holds: true });
      for (const [part, own] of Object.entries(base.parts)) for (const [key, value] of Object.entries(own)) {
        if (typeof value !== 'number') continue;
        const [least, most] = WAY_FIELD_SPECS[`${part}.${key}`]!.range;
        expect(value >= least && value <= most, `${base.id} ${part}.${key} ${value}`).toBe(true);
      }
    }
  });
  it('one varied stays its own kind and leaves its base as it was', () => {
    const was = JSON.stringify(wayBase('walker')), made = body(vary(sure(bases.original('mover:walker')), 42, 0.7, bases));
    expect(made.parts.land.speedMps).not.toBe(wayBase('walker').parts.land.speedMps);
    expect(made.parts.air.enabled).toBe(false);
    expect(JSON.stringify(wayBase('walker'))).toBe(was);
  });
  it('one that takes the water part of a swimmer lives in both, one with wings too in all three', () => {
    const both = sure(lend(sure(bases.original('mover:walker')), 'water', 'mover:swimmer', 'water', bases)), three = body(lend(both, 'air', 'mover:flier', 'air', bases));
    expect(three.parts.water).toEqual(wayBase('swimmer').parts.water);
    expect([three.parts.land.enabled, three.parts.water.canSwim, three.parts.air.enabled]).toEqual([true, true, true]);
  });
  it('a blend lies between its two', () => {
    const speed = body(blend('mover:grazer', 'mover:walker', 0.4, 99, bases)).parts.land.speedMps;
    expect(speed === 2.1 || speed === 1.4 || (speed > 1.4 && speed < 2.1)).toBe(true);
  });
  it('nothing walks where there is no life, and nobody carts where there are no peoples', () => {
    const causes = { warmth: 288, pull: 9.8, air: 101325, water: 0.7 };
    expect(draw('mover', { causes, imagined: [] }, 1, bases).ok).toBe(false);
    for (let seed = 0; seed < 20; seed++) expect(moverOf(sure(draw('mover', { causes, imagined: ['life'] }, seed, bases)).record)!.parts.space.enabled).toBe(false);
  });
});
describe('asked in words', () => {
  const ask = { now: 0n, layer: 'ground', heightM: 0 };
  it('says what is missing', () => {
    expect(inspectWays({ ...ask, action: 'find', words: ['walker', '0', '0', '1', '1'] }, {})).toEqual({ ok: false, error: { kind: 'needs-place', needs: 'a world with ground' } });
    expect(inspectWays({ ...ask, action: 'fly', words: [] }, {})).toMatchObject({ ok: false, error: { kind: 'no-such-action' } });
  });
});
