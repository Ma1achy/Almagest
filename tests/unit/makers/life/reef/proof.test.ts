import { describe, expect, it } from 'vitest';
import {
  type WorldProofResult,
  buildWorldScenarioShot,
  runOldVsNewParity,
  runWorldProof,
} from '../../../../../src/makers/life/reef/proof';
import { PROOF_WORLDS } from '../../../../../src/makers/life/reef/sea-worlds';

const yieldLoop = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

describe('reef light-picture adapter, OLD-vs-NEW parity, and three-world proof', () => {
  it('matches OLD reference garden-2m, garden-night fluorescence, bleached, and deep drifters at the same record', async () => {
    const parity = runOldVsNewParity({ renderCpu: true, widthPx: 64, heightPx: 40, farM: 7 });
    await yieldLoop();

    expect(parity.garden2m.stats.settledCount).toBeGreaterThan(20);
    expect(parity.garden2m.packet.surfaces.meshes.length).toBeGreaterThan(5);
    expect(parity.garden2m.packet.volumes.some(v => v.kind === 'water-column')).toBe(true);
    expect(parity.garden2m.packet.points.length).toBeGreaterThan(10);
    expect(parity.garden2m.stats.fishCount).toBeGreaterThan(5);
    expect(parity.garden2m.imageMetrics!.hitShare).toBeGreaterThan(0.7);
    expect(parity.garden2m.imageMetrics!.meanLuma).toBeGreaterThan(0.05);

    expect(parity.gardenNight.isNight).toBe(true);
    expect(parity.gardenNight.fluorescenceWatts).toBeGreaterThan(0);
    expect(parity.gardenNight.stats.lampCount).toBeGreaterThan(0);
    expect(parity.gardenNight.imageMetrics!.fluorescenceMeanLuma).toBeGreaterThan(0);
    expect(parity.gardenNight.imageMetrics!.greenToRedRatio).toBeGreaterThan(1.2);
    expect(parity.gardenNight.imageMetrics!.meanLuma).toBeLessThan(parity.garden2m.imageMetrics!.meanLuma);

    expect(parity.bleached.dynamics.phase).toBe('bleached');
    expect(parity.bleached.dynamics.bleachShare).toBeGreaterThan(0.75);
    expect(parity.bleached.imageMetrics!.meanLuma).toBeGreaterThan(parity.garden2m.imageMetrics!.meanLuma * 0.9);
    expect(parity.bleached.imageMetrics!.blueToRedRatio).toBeGreaterThan(0.9);

    expect(parity.drifters.bioluminescenceWatts).toBeGreaterThan(0);
    expect(parity.drifters.packet.points.filter(p => p.kind === 'drifter-spark').length).toBeGreaterThan(40);
    expect(parity.drifters.imageMetrics!.maxLuma).toBeGreaterThan(0.15);
    expect(parity.drifters.imageMetrics!.meanB).toBeGreaterThan(parity.drifters.imageMetrics!.meanR);
  });

  it('proves 3 depths, day/night glow, healthy/bleached/recovered, swaying kelp wood, seagrass, and vent on 3 generated worlds', async () => {
    const results: WorldProofResult[] = [];
    for (const world of PROOF_WORLDS) {
      results.push(runWorldProof(world, { renderCpu: true, widthPx: 48, heightPx: 30, farM: 6 }));
      await yieldLoop();
    }
    expect(results.length).toBe(3);
    expect(results.some(r => r.world.allSea)).toBe(true);

    for (const worldResult of results) {
      expect(worldResult.earthKindsCount).toBe(42);
      expect(worldResult.imaginedKindsCount).toBeGreaterThanOrEqual(4);
      expect(worldResult.kelpSwayDeltaM).toBeGreaterThan(0.05);

      const byScenario = new Map(worldResult.shots.map(s => [s.scenario, s]));
      const shallow = byScenario.get('shallow-day')!;
      const midHealthy = byScenario.get('mid-day-healthy')!;
      const midNight = byScenario.get('mid-night-glow')!;
      const midBleached = byScenario.get('mid-day-bleached')!;
      const midRecovered = byScenario.get('mid-day-recovered')!;
      const deep = byScenario.get('deep-day')!;
      const kelp = byScenario.get('kelp-wood')!;
      const seagrass = byScenario.get('seagrass-bank')!;
      const vent = byScenario.get('hydrothermal-vent')!;

      expect(shallow.depthM).toBeLessThan(midHealthy.depthM);
      expect(midHealthy.depthM).toBeLessThan(deep.depthM);
      expect(shallow.community).toBe('coral-reef');
      expect(midHealthy.community).toBe('coral-reef');
      expect(shallow.stats.settledCount).toBeGreaterThan(5);
      expect(midHealthy.stats.settledCount).toBeGreaterThan(10);
      expect(deep.stats.settledCount).toBeGreaterThan(2);

      expect(midNight.isNight).toBe(true);
      expect(midNight.fluorescenceWatts).toBeGreaterThan(0);
      expect(midNight.imageMetrics!.fluorescenceMeanLuma).toBeGreaterThan(0);
      expect(midNight.imageMetrics!.meanLuma).toBeLessThan(midHealthy.imageMetrics!.meanLuma);

      expect(midBleached.dynamics.phase).toBe('bleached');
      expect(midBleached.dynamics.bleachShare).toBeGreaterThan(0.7);
      expect(midRecovered.dynamics.bleachShare).toBeLessThan(0.15);
      expect(midRecovered.dynamics.phase).not.toBe('bleached');

      expect(kelp.community).toBe('kelp-forest');
      expect(kelp.stats.kelpCount).toBeGreaterThan(5);
      expect(kelp.imageMetrics!.hitShare).toBeGreaterThan(0.4);

      expect(seagrass.community).toBe('seagrass-meadow');
      expect(seagrass.stats.seagrassCount).toBeGreaterThan(10);

      expect(vent.community).toBe('hydrothermal-vent');
      expect(vent.stats.ventChimneys).toBeGreaterThanOrEqual(1);
      expect(vent.stats.volumeCount).toBeGreaterThanOrEqual(2);
      expect(vent.thermalVentWatts).toBeGreaterThan(0);
      expect(vent.imageMetrics!.smokeOpacityMean).toBeGreaterThan(0);
    }
  });

  it('keeps imagined relatives off by default and activates them cleanly on alien-sea worlds when enabled', () => {
    const alienDefault = buildWorldScenarioShot(PROOF_WORLDS[2]!, 'mid-day-healthy', { renderCpu: false, farM: 6 });
    const alienImagined = buildWorldScenarioShot(
      { ...PROOF_WORLDS[2]!, imaginedLife: true },
      'mid-day-healthy',
      { renderCpu: false, farM: 6 },
    );

    expect(alienDefault.packet.colonies.every(c => !c.record.imagined)).toBe(true);
    expect(alienImagined.packet.habitat.imaginedLife).toBe(true);
    expect(alienImagined.packet.colonies.length).toBeGreaterThan(5);
    expect(alienImagined.packet.colonies.some(c => c.record.imagined)).toBe(true);
  });
});

