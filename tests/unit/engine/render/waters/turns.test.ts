import { expect, it } from 'vitest';
import { seaCore } from '../../../../../src/makers/land/sea/core';
import { CALL_WORDS, laterPasses, neededOf, planTurns } from '../../../../../src/engine/render/waters/surface/turns';
import { able } from '../../../helpers/native';
import { openShore } from './shore-view';

const over = (wide: number, rowCount: number) => ({ rowStart: 0, rowCount, left: 0, wide });

it('gives every later pass its own count, and every group the call that the one before makes', () => {
  const plan = planTurns([{ frame: 1, firsts: 268, over: over(1920, 720) }, { frame: 2, firsts: 9, over: undefined }, { frame: 3, firsts: 1, over: over(24, 32) }]), claims = plan.waters.flatMap(({ turns }) => turns.flatMap(turn => turn.claims)), calls = plan.waters.flatMap(({ turns }) => turns.map(({ call }) => call));
  expect(claims.length).toBe(2 * 268 + 2);
  expect(new Set([...claims, ...calls, plan.left]).size).toBe(claims.length + calls.length + 1);
  expect(Math.min(...claims)).toBeGreaterThan(plan.left);
  expect(Math.max(...claims)).toBe(plan.words.length - 1);
  for (const { calls: first, turns } of plan.waters) {
    if (!turns.length) continue;
    let next = first;
    for (const turn of turns) {
      expect(turn.call).toBe(next);
      next = turn.calls;
    }
    expect(plan.left).toBe(next + CALL_WORDS - 1);
    expect(turns.at(-1)!.claims.length).toBe(1);
  }
  expect([...plan.words.subarray(0, CALL_WORDS)]).toEqual([240, 90, 0, 0]);
});

it('records the later passes that the picture before needed and a quarter more, and all of them where none says', () => {
  const water = { frame: 1, firsts: 100, over: over(1920, 720) }, before = (later: number, left = 0, firsts = 100, frame = 1) => ({ left, waters: [{ frame, firsts, later }] });
  for (const [later, passes] of [[1, 3], [2, 4], [20, 25], [64, 80], [180, 200]] as const) expect(laterPasses(water, before(later))).toBe(passes);
  expect(laterPasses(water, before(0))).toBe(2);
  for (const other of [undefined, before(0, 1), before(0, 0, 140), before(0, 0, 100, 2)]) expect(laterPasses(water, other)).toBe(200);
  expect(laterPasses({ ...water, over: undefined }, undefined)).toBe(0);
  const plan = planTurns([water]), counts = plan.words.slice();
  plan.waters[0]!.turns.flatMap(({ claims }) => claims).slice(0, 5).forEach(word => { counts[word] = 9; });
  counts[plan.left] = 7;
  expect(neededOf(plan, counts)).toEqual({ left: 7, waters: [{ frame: 1, firsts: 100, later: 5 }] });
});

// source: OURS, a ray that may not go on by itself: one stretch a pass
const STOPS = 'var<private> asked: u32;\nfn water_claims(looks: u32) -> bool { asked++; return find.claims > 0u && asked == 1u; }';
it.runIf(able)('meets the same water whether or not its rays had to wait between their stretches', async () => {
  await seaCore.soon();
  const shore = await openShore({ slope: 0.07, heightM: 3.6, periodS: 14, atS: 1146, eyeM: [-84.5, 0, 2.5], aimDeg: [58, 1], focalPx: 1000, width: 6, height: 350 });
  const stops = (code: string) => {
    const free = 'fn water_claims(looks: u32) -> bool { return true; }';
    if (!code.includes(free)) throw new Error('The stand-in for the claims has changed');
    return code.replace(free, STOPS);
  }, turns = (many: number) => Array.from({ length: many }, (_, i) => ({ stretch: 20, claims: i }));
  shore.find(code => code);
  const whole = shore.words().slice();
  shore.find(stops, turns(1));
  const first = shore.words().slice();
  shore.find(stops, turns(14));
  const stopped = shore.words();
  const unlike = (a: Uint32Array, b: Uint32Array) => a.reduce((sum, word, i) => sum + Number(word !== b[i]), 0);
  expect(unlike(whole, first)).toBeGreaterThan(0);
  expect(unlike(whole, stopped)).toBe(0);
}, 600_000);
