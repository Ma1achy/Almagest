import { expect, it } from 'vitest';
import { shapesOf, turnsOf } from '../../../../../../src/makers/built/made/core';

const OLD = 'base station sunup=20 sunaz=60 world=4 turn=2.2 cloud=0.6', LOOSE = `${OLD} loose=1`;
const count = (line: string) => shapesOf(line).reduce((a, s) => a + s.triangles, 0);

it('are the same triangles, put by themselves only when asked', () => { expect(count(LOOSE)).toBe(count(OLD)); expect(turnsOf(OLD)).toEqual([]); expect(turnsOf(LOOSE)).toHaveLength(4); }, 60_000);
