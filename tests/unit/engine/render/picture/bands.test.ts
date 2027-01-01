import { describe, expect, it } from 'vitest';
import { channelsOf, powerW } from '../../../../../src/engine/render/picture/bands';
import type { LightOf } from '../../../../../src/makers/shared/light/gives';

const channelsAt = (um: number) => {
  const channels = channelsOf({ z: 0, channels: [[[um, 1]], [[um, 1]], [[um, 1]]] });
  if (!channels.ok) throw Error(channels.error.kind);
  return channels.value;
};

describe('the power of a light in the bands of a picture', () => {
  it('is summed once for each set of bands', () => {
    let asked = 0;
    const light = { gives: () => { asked++; return { ok: true, value: { totalWatts: 2 } }; } } as unknown as LightOf;
    for (let picture = 0; picture < 3; picture++) expect(powerW(light, channelsAt(.55))).toEqual({ ok: true, value: [2, 2, 2] });
    expect(asked).toBe(3);
    powerW(light, channelsAt(.65));
    expect(asked).toBe(6);
  });

  it('asks again after a fault', () => {
    let late = true;
    const light = { gives: () => late ? { ok: false, error: { kind: 'not-in-yet' } } : { ok: true, value: { totalWatts: 1 } } } as unknown as LightOf;
    expect(powerW(light, channelsAt(.55)).ok).toBe(false);
    late = false;
    expect(powerW(light, channelsAt(.55))).toEqual({ ok: true, value: [1, 1, 1] });
  });
});
