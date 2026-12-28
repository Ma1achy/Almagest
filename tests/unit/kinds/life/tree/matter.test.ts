import { describe, expect, it } from 'vitest';
import '../../../../../src/makers/built/towns/settlements/stage';
import { TREES } from '../../../../../src/makers/life/flora/trees/all';
import { matterOf } from '../../../../../src/engine/simulate/life/tree/record';

describe('what trees and bushes are made of', () => {
  it('is known for every kind there is, the hedges of old villages too, green and turned', () => {
    const without: string[] = [], ids = Object.keys(TREES);
    for (const id of ids) for (const turned of [0, 4]) { try { matterOf(id, turned); } catch (e) { without.push(`${id}, ${turned}: ${(e as Error).message}`); } }
    expect(ids).toEqual(expect.arrayContaining(['hedge-thorn', 'hedge-hazel', 'hedge-holly']));
    expect(without).toEqual([]);
  });
});
