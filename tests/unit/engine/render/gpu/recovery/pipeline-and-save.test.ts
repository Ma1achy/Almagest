import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { viewport } from '../../../../../../src/engine/render/gpu/recovery/state';
import { bandRows, carefulSubmits, marchGroups, marchPlan, submitBudgetMs } from '../../../../../../src/engine/render/gpu/memory/march';
import { cheapSweep, exactWithin, gravityRadius, Lenses, SHARE, sweep } from '../../../../../../src/engine/simulate/light/lens/bend';
import { decodeStateFromHash, encodeStateToHash, parseGalaxyState, serializeGalaxyState } from '../../../../../../src/engine/render/frame/export';
import { fromSaved } from '../../../../../../src/names/place/photograph';
import { scenarioState } from '../../../run/config/scenario-state';

describe('R7, R8 & R9: one pipeline/wavelengths/lensing, graceful degradation, and exact save/link/photo restore', () => {
  it('hands over smoothly between weak-field and exact Schwarzschild geodesic lensing within 0.25 px and captures photon-sphere rays', () => {
    const solarMassKg = 1.98847e30;
    const holeKg = 4.3e6 * solarMassKg;
    const rg = gravityRadius(holeKg);
    const distM = 1e6 * rg;
    const pixelRad = 1e-5;
    const lenses = valueOf(Lenses.create([{ id: 'sgr-a', at: [0, 0, distM], kg: holeKg, metric: { kind: 'hole' } }], pixelRad));

    const bHandover = exactWithin(pixelRad);
    const rRg = distM / rg;
    const thetaHandover = bHandover / rRg;
    expect(Math.abs(sweep(rRg, thetaHandover)! - cheapSweep(rRg, thetaHandover)) / pixelRad).toBeCloseTo(SHARE, 2);

    const thetaIn = (bHandover * 0.99999) / rRg;
    const thetaOut = (bHandover * 1.00001) / rRg;
    const inside = valueOf(lenses.bend([Math.sin(thetaIn), 0, Math.cos(thetaIn)]));
    const outside = valueOf(lenses.bend([Math.sin(thetaOut), 0, Math.cos(thetaOut)]));
    expect(inside.by).toBe('exact');
    expect(outside.by).toBe('cheap');
    const stepAngle = Math.hypot(
      inside.to![0] - outside.to![0],
      inside.to![1] - outside.to![1],
      inside.to![2] - outside.to![2],
    );
    expect(stepAngle / pixelRad).toBeLessThan(SHARE + 0.02);

    const thetaCapture = (2.5 * rg) / distM;
    expect(valueOf(lenses.bend([Math.sin(thetaCapture), 0, Math.cos(thetaCapture)]))).toEqual({ to: null, gain: 0, by: 'exact' });

    const imgs = valueOf(lenses.images([1e-6 * distM, 0, 2 * distM]));
    expect(imgs.length).toBeGreaterThanOrEqual(2);
    expect(imgs[0]!.gain).toBeGreaterThan(1);
  });

  it('scales render resolution and GPU command-buffer slices down cleanly for weaker or recovering devices', () => {
    const weakLimits = {
      maxTextureDimension2D: 2048,
      maxBufferSize: 32 << 20,
      maxStorageBufferBindingSize: 16 << 20,
    } as GPUSupportedLimits;

    const tier0 = viewport(3840, 2160, weakLimits, 0);
    const tier2 = viewport(3840, 2160, weakLimits, 2);
    expect(tier0.width).toBeLessThanOrEqual(2048);
    expect(tier2.width * tier2.height).toBeLessThan(tier0.width * tier0.height);
    expect(tier2.width).toBeGreaterThanOrEqual(64);
    expect(tier2.height).toBeGreaterThanOrEqual(64);

    try {
      carefulSubmits(false);
      expect(submitBudgetMs()).toBe(120);
      const normalPlan = marchPlan(240);
      expect(normalPlan).toEqual({ perSubmit: 1, bands: 2 });

      carefulSubmits(true);
      expect(submitBudgetMs()).toBe(40);
      const carefulPlan = marchPlan(240);
      expect(carefulPlan).toEqual({ perSubmit: 1, bands: 6 });
      expect(marchGroups(0, 1, carefulPlan)).toHaveLength(6);
      expect(bandRows(1080, carefulPlan.bands) % 2).toBe(0);
    } finally {
      carefulSubmits(false);
    }
  });

  it('reads only a recognised place suffix and rejects a malformed target', () => {
    const state = { ...scenarioState(640, 400, 'spiral'), version: 'galaxy-jepa-s0-v5' as const };
    const hash = encodeStateToHash(state);
    expect(decodeStateFromHash(hash + '&at=e30')?.params.seed).toBe(state.params.seed);
    expect(decodeStateFromHash(hash + '&garbage')).toBeNull();
    expect(fromSaved({ hash: hash + '&garbage', moment: '0' }, 'spiral')).toBeNull();
    const saved = JSON.parse(serializeGalaxyState(state));
    saved.camera.navigation.aim = [0, 'bad', 1];
    expect(parseGalaxyState(JSON.stringify(saved)).camera.aim).toBeUndefined();
  });
});
