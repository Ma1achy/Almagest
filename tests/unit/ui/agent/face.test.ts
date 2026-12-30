import { describe, expect, it } from 'vitest';
import { drawGrid } from '../../../../src/session/inquiry/face/grid';
import { directionAt, leavesOf, unitOfName } from '../../../../src/session/inquiry/face/leaves';
import { faceVerbAsked } from '../../../../src/session/inquiry/face/verb';
import { faceNames, faceRoom } from '../../../../src/ui/agent/face-room.dev';
import { NONE } from '../../../../src/universe/common';
import type { VerbAsk } from '../../../../src/session/plug/contract';

const value = { radiusM: 2, at: ({ direction }: { direction: readonly number[] }) => ({ ok: true, value: { heightM: direction[2]! * 100, rock: direction[2]! > 0 ? 'high' : 'low' } }) };
const take = (async () => ({ ok: true, value: { of: async ({ moment }: { moment: bigint }) => ({ ok: true, value: { ...value, dayKelvin: 290 + Number(moment >> 32n) / 86400 } }) } })) as unknown as VerbAsk['take'];
const ask = (...args: string[]) => faceVerbAsked({ args, flags: {}, seed: 1, how: NONE, moment: 0n, address: 'here', take, room: faceRoom(NONE) });
const told = async (...args: string[]) => {
  const answer = await ask(...args);
  if (!answer.ok) throw Error(JSON.stringify(answer.error));
  return answer.value as Record<string, never>;
};

describe('any face is read by its values', () => {
  it('takes units from the names of fields', () => {
    expect([unitOfName('heightM'), unitOfName('sunlightWm2'), unitOfName('windMS'), unitOfName('meanKelvin'), unitOfName('iceM2'), unitOfName('name')]).toEqual(['m', 'W/m²', 'm/s', 'K', 'm²', '']);
    expect(leavesOf({ a: { heightM: 1 }, list: [1, 2, 3, 4], at: (x: number) => x }).asks).toEqual(['at']);
  });
  it('puts north up', () => expect(directionAt(90, 0)[2]).toBeCloseTo(1));
  it('scales numbers, differences and names', () => {
    expect(drawGrid([0, 10], 2, 'm').scale).toMatchObject({ kind: 'ramp', least: 0, most: 10 });
    expect(drawGrid([-1, 3], 2, 'm', true).scale).toMatchObject({ kind: 'difference', least: -3, most: 3 });
    expect(drawGrid(['b', 'a'], 2, '').scale.legend.map(l => l.means)).toEqual(['a', 'b']);
  });
  it('reads, maps and compares a face it has never seen', async () => {
    expect(faceNames()).toContain('climate');
    const read = await told('read', 'climate', '10', '20');
    expect((read.here as unknown as { path: string; unit: string }[]).map(l => [l.path, l.unit])).toEqual([['heightM', 'm'], ['rock', '']]);
    const map = await told('map', 'climate', 'heightM');
    expect(map.scale).toMatchObject({ unit: 'm' });
    expect(atob(map.png as unknown as string).slice(1, 4)).toBe('PNG');
    const diff = await told('diff', 'climate', '10', '20');
    expect(diff.changed).toContainEqual({ path: 'dayKelvin', unit: 'K', before: 290, after: 381, change: 91 });
  });
  it('refuses a face or a path that is not there', async () => {
    expect((await ask('read', 'nothing')).ok).toBe(false);
    expect((await ask('map', 'climate', 'nothing')).ok).toBe(false);
  });
});
