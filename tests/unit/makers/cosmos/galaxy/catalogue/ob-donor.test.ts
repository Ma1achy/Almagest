import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import {
  buildCanonicalObDonorCatalogue,
} from '../../../../../../tools/build/tables/ob-donor-catalogue';

describe('offline canonical OB donor catalogue', () => {
  it.each(['spiral', 'barred', 'flocculent'] as const)(
    'captures %s without changing the stellar and nebular records',
    (presetId) => {
      const catalogue = buildCanonicalObDonorCatalogue({ presetId });
      const { canonicalParams, canonicalSceneKey, donors } = catalogue;
      const control = generateProceduralSplats(canonicalParams);
      const captured = generateProceduralSplats(canonicalParams, { obRootDonorSceneRevision: canonicalSceneKey });
      expect(control).not.toHaveProperty('obRootDonors');
      expect(captured.structureCtx.clusters).toEqual(control.structureCtx.clusters);
      expect(captured.structureCtx.hii).toEqual(control.structureCtx.hii);
      expect(captured.structureCtx.gas?.ionised).toEqual(control.structureCtx.gas?.ionised);
      expect(captured.obRootDonors).toEqual(donors);
      expect(donors.length).toBeGreaterThan(0);
      const record = donors[0]!;
      const cluster = captured.structureCtx.clusters?.[record.macroIndex];
      expect(cluster?.center).toEqual(record.positionHr);
      expect(cluster?.logAgeYr).toBe(record.logAgeYr);
      expect(cluster?.logZSolar).toBe(record.logZSolar);
      expect(cluster?.seed).toBe(80000 + record.id.candidateIndex);
      const donorsBySlot = new Map(donors.map(donor => [donor.macroIndex, donor]));
      const anchors = captured.structureCtx.anchors.filter(anchor => anchor.kind === 1);
      expect(anchors.length).toBeGreaterThan(0);
      for (const anchor of anchors) {
        const donor = donorsBySlot.get(anchor.macroRootSlot!);
        expect([anchor.x, anchor.y, anchor.z]).toEqual(donor?.positionHr);
        expect(anchor.lum1e6Lsun).toBe(donor?.luminosity1e6LsunR);
      }
      expect(control.structureCtx.anchors).toEqual(captured.structureCtx.anchors);
      expect(record.id.sceneRevision).toBe(canonicalSceneKey);
    },
  );

  it('normalizes default values and changes identity when full physical allocation changes', () => {
    const standard = buildCanonicalObDonorCatalogue({ presetId: 'spiral' });
    const restated = buildCanonicalObDonorCatalogue({
      sourceBudget: 'desktop_96k', model: { enableCameraStars: true, seed: 628 }, presetId: 'spiral',
    });
    expect(restated).toEqual(standard);
    const smaller = buildCanonicalObDonorCatalogue({ presetId: 'spiral', sourceBudget: 'laptop_32k' });
    expect(smaller.canonicalSceneKey).not.toBe(standard.canonicalSceneKey);
    expect(smaller.canonicalParams.nStellar).toBe(4600);
    expect(smaller.donors.length).toBe(standard.donors.length);
    expect(smaller.donors.map(d => d.positionHr)).toEqual(standard.donors.map(d => d.positionHr));
    const differentLuminosity = buildCanonicalObDonorCatalogue({
      presetId: 'spiral', model: { intrinsicLum1e6LsunR: 22500 },
    });
    expect(differentLuminosity.canonicalSceneKey).not.toBe(standard.canonicalSceneKey);
    expect(differentLuminosity.donors[0]?.luminosity1e6LsunR).not.toBe(standard.donors[0]?.luminosity1e6LsunR);
  });

  it('excludes presentation directives from identity', () => {
    const preset = SCENARIO_BY_ID.get('spiral')!;
    const previous = { ...preset.params };
    const standard = buildCanonicalObDonorCatalogue({ presetId: 'spiral' });
    try {
      Reflect.set(preset.params, 'photometricLit', true);
      const viewChange = buildCanonicalObDonorCatalogue({ presetId: 'spiral' });
      expect(viewChange.canonicalSceneKey).toBe(standard.canonicalSceneKey);
      expect(viewChange.donors).toEqual(standard.donors);
      preset.params.unrestricted = !previous.unrestricted;
      expect(buildCanonicalObDonorCatalogue({ presetId: 'spiral' }).canonicalSceneKey).not.toBe(standard.canonicalSceneKey);
    } finally {
      Reflect.deleteProperty(preset.params, 'photometricLit');
      preset.params.unrestricted = previous.unrestricted;
    }
  });

  it.each([
    { presetId: 'antennae_merger', model: { mStage: 2.3501 } },
    { presetId: 'antennae_merger', model: { mStage: 2.3504 } },
    { presetId: 'spiral', model: { mTime: 11.65 } },
    { presetId: 'spiral', model: { nStellar: 3200, nDustEmit: 1600 } },
    { presetId: 'spiral', sourceBudget: 'scrub' },
    { presetId: 'spiral', sceneRevision: 'caller-chosen' },
    { presetId: 'spiral', camera: { zoom: 14 } },
  ])('rejects out-of-contract or transient input %j', (recipe) => {
    // @ts-expect-error
    expect(() => buildCanonicalObDonorCatalogue(recipe)).toThrow();
  });
});
