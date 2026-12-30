import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { parseSceneConditioning } from '../../../../../../src/makers/cosmos/galaxy/presets/scene-conditioning';

describe('versioned scene conditioning', () => {
  it('preserves a seeded scene for a no-op and replays a mock model edit deterministically', () => {
    const base = { ...PRESETS.spiral, nStellar: 800, nDustEmit: 200 };
    const populations = (params: typeof base) => {
      const { structureCtx, dustColumnBudget } = generateProceduralSplats(params);
      return { young: structureCtx.young!, dustColumnBudget };
    };
    const original = populations(base);
    expect(original.young.length).toBeGreaterThan(0);
    expect(original.dustColumnBudget).toBeGreaterThan(0);
    const unchanged = valueOf(parseSceneConditioning({ version: 1, intrinsic: {} }));
    expect(populations({ ...base, ...unchanged })).toEqual(original);

    const patch = valueOf(parseSceneConditioning(JSON.parse('{"version":1,"intrinsic":{"arms":4,"dust":0.6}}')));
    const params = { ...base, ...patch };
    expect(params.seed).toBe(base.seed);
    expect(params.arms).toBe(4);
    const modified = populations(params);
    expect(modified.young).not.toEqual(original.young);
    expect(modified.dustColumnBudget).not.toBe(original.dustColumnBudget);
    expect(populations(params)).toEqual(modified);
  });

  it.each([
    null,
    { version: 2, intrinsic: {} },
    { version: 1, intrinsic: { seed: 10 } },
    { version: 1, intrinsic: { inclinationDeg: 80 } },
    { version: 1, intrinsic: { arms: 4.5 } },
    { version: 1, intrinsic: { arms: 12 } },
    { version: 1, intrinsic: { dust: NaN } },
    { version: 1, intrinsic: { thick: 0.8 } },
    { version: 1, intrinsic: { arms: '4' } },
    { version: 1, intrinsic: { intrinsicLum1e6LsunR: Number.MAX_VALUE } },
    Object.create({ version: 1, intrinsic: {} }),
    { version: 1, intrinsic: Object.create({ arms: 4 }) },
  ])('rejects invalid or nonintrinsic controls %j', (input) => {
    expect(parseSceneConditioning(input)).toMatchObject({ ok: false, error: { message: expect.any(String) } });
  });
});
