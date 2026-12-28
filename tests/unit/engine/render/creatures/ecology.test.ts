import { it, expect, describe } from 'vitest';
import {
  speciesForHome,
  evaluateWindLifeBudget,
  bodyOf,
  playerVisibleSpecies,
  getBaseBodyDesign,
  builderShapeOf,
  bodyLevelsOf,
  BODY_THING_LEVEL_RECIPE,
  unpickedBodySheet,
} from '../../../../../src/makers/life/creatures';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { drawBodyDebugIntoFlatScene, runBodiesVerb, toEngineContactShapes, contactDistanceAtM, drawSheetIntoFlatScene } from '../../../../../src/engine/render/creatures';

describe('bodies: from a species to a body, grown not drawn', () => {

  it('places species for all six new homes with tolerances, keeps imagined life off by default, and never names or marks living boulders for players', () => {
    expect(speciesForHome({ home: 'giants-air' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'giants-air' }).species.length).toBe(0);
    expect(speciesForHome({ home: 'rock-world' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'other-chemistry' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'wild-seas' }).enabled).toBe(false);
    expect(speciesForHome({ home: 'wind-fed', wind: { seed: 1, windSpeedMS: 20, airDensityKgM3: 2, starLightFluxWM2: 5 } }).enabled).toBe(false);

    const giantsOn = speciesForHome({ home: 'giants-air', imaginedLife: true });
    expect(giantsOn.enabled).toBe(true);
    expect(giantsOn.species.length).toBeGreaterThanOrEqual(3);

    const chemOn = speciesForHome({ home: 'other-chemistry', imaginedLife: true });
    expect(chemOn.species.length).toBe(8);
    expect(chemOn.species.some(s => s.id === 'chem-sky-rope')).toBe(true);

    const seaOn = speciesForHome({ home: 'wild-seas', imaginedLife: true });
    expect(seaOn.species.length).toBeGreaterThanOrEqual(3);

    const calmWind = evaluateWindLifeBudget({ seed: 2, windSpeedMS: 2, airDensityKgM3: 1.2, starLightFluxWM2: 500, imaginedLife: true });
    expect(calmWind.windBeatsLight).toBe(false);
    const galeWind = speciesForHome({
      home: 'wind-fed',
      wind: { seed: 3, windSpeedMS: 22, airDensityKgM3: 2.2, starLightFluxWM2: 8, imaginedLife: true },
    });
    expect(galeWind.species.length).toBe(6);

    const shallowReef = speciesForHome({ home: 'reef', reef: { seed: 4, depthM: 4 } });
    const mesophoticReef = speciesForHome({ home: 'reef', reef: { seed: 4, depthM: 55 } });
    const abyssalVent = speciesForHome({ home: 'reef', reef: { seed: 4, depthM: 2200, ventActivityShare: 0.9 } });
    expect(shallowReef.species.length).toBeGreaterThan(4);
    expect(mesophoticReef.species.some(s => s.base === 'reef-deep-plate' || s.base === 'reef-red-fan')).toBe(true);
    expect(abyssalVent.species.some(s => s.base === 'reef-vent-tubeworm')).toBe(true);

    for (const sp of [...giantsOn.species, ...chemOn.species, ...seaOn.species, ...galeWind.species, ...shallowReef.species]) {
      const grown = bodyOf(sp, { seed: sp.seed, ageShare: 0.55 }, 0n);
      expect(grown.ok).toBe(true);
    }

    const rockOn = speciesForHome({ home: 'rock-world', imaginedLife: true });
    expect(rockOn.enabled).toBe(true);
    expect(rockOn.species.length).toBeGreaterThan(0);
    expect(playerVisibleSpecies(rockOn.species)).toEqual([]);

    const rockBody = bodyOf(rockOn.species[0]!, { seed: 11, ageShare: 0.5 }, 0n);
    expect(rockBody.ok).toBe(true);
    if (rockBody.ok) {
      expect(rockBody.value.playerVisible).toBe(false);
      expect(rockBody.value.senses.length).toBe(0);

      const scene = new FlatScene();
      const debugDraw = drawBodyDebugIntoFlatScene(scene, rockBody.value);
      expect(debugDraw.drawn).toBe(false);
      expect(debugDraw.speciesId).toBe('');
      expect(scene.lines.count).toBe(0);
      expect(scene.marks.count).toBe(0);

      const verbHomes = runBodiesVerb({ action: 'homes', target: 'rock-world', imaginedLife: true });
      expect(verbHomes.ok).toBe(true);
      if (verbHomes.ok && verbHomes.value.action === 'homes') {
        expect(verbHomes.value.speciesIds).toEqual([]);
        expect(verbHomes.value.reasonIfEmpty).toBeUndefined();
      }

      const verbGrowHidden = runBodiesVerb({ action: 'grow', target: 'lith-7-0' });
      expect(verbGrowHidden.ok).toBe(false);
      if (!verbGrowHidden.ok) expect(verbGrowHidden.error).toEqual({ kind: 'unknown-base', baseId: 'lith-7-0' });
    }
  });

  it('hands builder landforms and convex contact solids to ground/contact, inscribes coarse LOD under fine, and renders debug views & verbs', () => {
    const builderTargets = [
      { id: 'reef-table', kind: 'coral' as const },
      { id: 'wind-cilia-mat', kind: 'mat' as const },
      { id: 'aloft-hollowhill', kind: 'float' as const },
      { id: 'wind-gorge-span', kind: 'web' as const },
      { id: 'nest-mound', kind: 'nest' as const },
    ];

    for (const bt of builderTargets) {
      const baseRes = getBaseBodyDesign(bt.id);
      expect(baseRes.ok).toBe(true);
      if (!baseRes.ok) continue;
      const bodyRes = bodyOf(
        {
          id: bt.id,
          seed: 21,
          baseId: bt.id,
          kind: baseRes.value.kind,
          massKg: baseRes.value.referenceMassKg,
          heightM: baseRes.value.referenceHeightM,
          builderKind: bt.kind,
          world: { imaginedLife: true, airDensityKgM3: bt.kind === 'float' ? 3.5 : 1.225 },
        },
        { seed: 21, ageShare: 0.6 },
        0n,
      );
      expect(bodyRes.ok).toBe(true);
      if (!bodyRes.ok) continue;
      const built = builderShapeOf(bodyRes.value, { positionM: [10, -5, 0], yawRad: 0.4 });
      expect(built.ok).toBe(true);
      if (!built.ok) continue;

      expect(built.value.builderKind).toBe(bt.kind);
      expect(built.value.landform.heightDeltaAtM(10, -5)).toBeGreaterThan(0);
      expect(built.value.landform.heightDeltaAtM(1000, 1000)).toBe(0);
      expect(built.value.contactSolids.length).toBeGreaterThan(0);

      const engineShapes = toEngineContactShapes(built.value.contactSolids);
      expect(engineShapes.length).toBe(built.value.contactSolids.length);
      expect(contactDistanceAtM(built.value.contactSolids, [1000, 1000, 1000])).toBeGreaterThan(500);
    }

    const wolfRes = bodyOf({ id: 'wolf', seed: 3, baseId: 'wolf', massKg: 42, heightM: 0.82 });
    expect(wolfRes.ok).toBe(true);
    if (!wolfRes.ok) return;
    const levels = bodyLevelsOf(wolfRes.value);

    expect(levels.mark.errorM).toBeGreaterThan(levels.axes.errorM);
    expect(levels.axes.errorM).toBeGreaterThan(levels.coarse.errorM);
    expect(levels.coarse.errorM).toBeGreaterThan(levels.fine.errorM);
    expect(levels.fine.errorM).toBe(0);
    expect(levels.fine.triangleCount).toBeGreaterThan(levels.coarse.triangleCount);
    expect(levels.coarse.inwardBiasM).toBeGreaterThan(0);

    const maxExtent = (pos: Float32Array) => {
      let maxR = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const d = Math.hypot(pos[i]!, pos[i + 1]!, pos[i + 2]!);
        if (d > maxR) maxR = d;
      }
      return maxR;
    };
    expect(maxExtent(levels.coarse.positionsM)).toBeLessThan(maxExtent(levels.fine.positionsM));
    expect(BODY_THING_LEVEL_RECIPE.levels).toEqual(['mark', 'axes', 'coarse', 'fine']);

    const scene = new FlatScene();
    const dbg = drawBodyDebugIntoFlatScene(scene, wolfRes.value);
    expect(dbg.drawn).toBe(true);
    expect(dbg.boneLines.length).toBe(wolfRes.value.bones.length);
    expect(dbg.boneLines.every(l => l.cause.length > 0)).toBe(true);
    expect(dbg.massBalls.every(m => m.cause.length > 0)).toBe(true);
    expect(scene.lines.count).toBe(wolfRes.value.bones.length * 2);
    expect(scene.marks.count).toBe(dbg.massBalls.length);

    const sheet64 = unpickedBodySheet({ kind: 'world-64', startSeed: 1 });
    expect(sheet64.ok).toBe(true);
    if (sheet64.ok) {
      expect(sheet64.value.count + sheet64.value.refusedCount).toBe(64);
      const sheetScene = new FlatScene();
      const sheetDrawings = drawSheetIntoFlatScene(sheetScene, sheet64.value);
      expect(sheetDrawings.length).toBe(sheet64.value.count);
    }

    expect(runBodiesVerb({ action: 'bases' }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'grow', target: 'wolf' }).ok).toBe(true);
    for (const target of ['creature:weir', 'creature:common-frog']) expect(runBodiesVerb({ action: 'grow', target }).ok, target).toBe(true);
    expect(runBodiesVerb({ action: 'grow', target: 'building:alpine-loft' })).toMatchObject({ ok: false, error: { kind: 'no-body' } });
    expect(runBodiesVerb({ action: 'limits', target: 'wolf', world: { gravityMS2: 18 } }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'kin', target: 'creature:weir' }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'life', target: 'oak', count: 9 }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'sheet', target: 'six-worlds' }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'homes', target: 'reef', depthM: 8 }).ok).toBe(true);
    expect(runBodiesVerb({ action: 'builders', target: 'reef-table' }).ok).toBe(true);
  });
});
