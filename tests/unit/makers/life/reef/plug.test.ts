import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import type { PlaceAsked, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import type { Common } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import type { Vector3 } from '../../../../../src/makers/life/flora/growth/kit';
import reefPlug from '../../../../../src/makers/life/reef/plug';
import { reefAsked, reefDoctor, reefFields } from '../../../../../src/makers/life/reef/tools';
import { plugFaults } from '../../../../../src/session/plug/register';
import { barePage, folderPlaces, places, worldOfKinds } from '../../../../../tools/checks/rules.mjs';
import { repeatedPlaces, slopPlaces } from '../../../../../tools/checks/slop/index.mjs';

function mockWater(overrides: {
  depthM?: number;
  warmthK?: number;
  ventActive?: boolean;
  ventStrength?: number;
  surfacePresent?: boolean;
} = {}): WaterReading {
  const depthM = overrides.depthM ?? 7.5;
  const warmthK = overrides.warmthK ?? 299.5;
  const surfacePresent = overrides.surfacePresent ?? true;
  const kdPerM = 0.065;
  const surfaceShare = Math.exp(-kdPerM * depthM);
  return {
    present: surfacePresent,
    surfacePresent,
    bodyKind: surfacePresent ? 'sea' : 'none',
    liquid: surfacePresent ? 'water' : null,
    liquidRecord: null,
    bedHeightM: -depthM,
    stillLevelM: 0,
    surfaceLevelM: 0,
    depthM,
    waterTableM: 0,
    aquiferDepthM: 0,
    flowEastMS: 0.16,
    flowNorthMS: 0,
    flowUpMS: 0,
    flowSpeedMS: 0.16,
    flowVectorBodyMS: [0.16, 0, 0] as Vector3,
    warmthK,
    saltGKg: 35,
    clearnessM: 1 / kdPerM,
    iceThicknessM: 0,
    iceCoverShare: 0,
    wave: {
      significantHeightM: 1.3,
      peakPeriodS: 8,
      directionEast: -1,
      directionNorth: 0,
      breakingShare: 0.1,
    },
    column: {
      depthM,
      clearanceAboveFloorM: 0,
      pressurePa: 101325 + 1025 * 9.81 * depthM,
      pressureBar: 1 + 0.1 * depthM,
      densityKgM3: 1025,
      warmthK,
      saltGKg: 35,
      oxygenShare: 0.9,
      calciteSaturation: 0.92,
      mixedLayerDepthM: 35,
      dailyClimbLayerDepthM: null,
      sealedByHighPressureIce: false,
      layer: 'mixed',
      zone: overrides.ventActive ? 'hydrothermal-vent' : 'epipelagic',
      wildZone: overrides.ventActive ? 'vents' : 'shallows',
      habitability: { habitable: true, growsImagined: false },
      grownConditions: { shelter: 0 },
      vent: {
        active: overrides.ventActive ?? false,
        strength: overrides.ventStrength ?? 0,
        fluidWarmthK: 640,
        plumeWarmingK: overrides.ventActive ? 8 : 0,
      },
      optics: {
        totalVisibleWm2: overrides.ventActive ? 0 : 420 * surfaceShare,
        surfaceShare: overrides.ventActive ? 0 : surfaceShare,
        minAttenuationPerM: kdPerM,
        bestWavelengthNm: 490,
      },
    },
    why: 'mock-sea',
  } as unknown as WaterReading;
}

function makeTake(water: WaterReading | null): Take {
  return (async (face: string) => {
    if (face === 'waters' && water) {
      return succeeded({
        of: async () => succeeded({ at: () => succeeded(water) }),
      });
    }
    return failed({ kind: 'not-in-yet', face, asker: 'reef' });
  }) as Take;
}

describe('reef plug, map fields, CLI/MCP verb, doctor, and Almagest static rules', () => {
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A3' });
  const asked: PlaceAsked = { address, moment: steps(86400) };
  const how: Common = { imagined: 0, peoples: 0 };

  it('registers a valid plug card with zero runtime imports and allowed face reads only', () => {
    expect(plugFaults([reefPlug])).toEqual([]);
    expect(reefPlug.id).toBe('reef');
    expect(reefPlug.reads).toEqual(['life', 'waters', 'climate', 'ground', 'light', 'substances', 'ages', 'star-tree']);
    expect('gives' in reefPlug).toBe(false);
    expect(reefPlug.views?.length).toBe(4);
    expect(reefPlug.verbs?.map(v => v.name)).toEqual(['reef']);

    const plugPath = resolve(process.cwd(), 'src/makers/life/reef/plug.ts');
    const source = readFileSync(plugPath, 'utf8');
    expect(source).not.toMatch(/^\s*import\s+(?!type\b)/m);
    expect(source).toContain('satisfies Plug;');
  });

  it('samples all seven reef map fields through Take and reports not-in-yet when waters is absent', async () => {
    expect(reefFields.map(f => f.id)).toEqual([
      'ground.reefCover',
      'ground.kelpCover',
      'ground.seagrassCover',
      'ground.reefBleaching',
      'ground.ventActivity',
      'ground.reefZone',
      'ground.reefGlow',
    ]);

    const missingTake = makeTake(null);
    const missingRes = await reefFields[0]!.from(asked, missingTake);
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) expect(missingRes.error.kind).toBe('not-in-yet');

    const reefTake = makeTake(mockWater({ depthM: 7.5, warmthK: 299.5 }));
    const site = { point: { dir: [1, 0, 0] as const }, address: { seed: 42, how } };
    const values: Record<string, number | string | null> = {};
    for (const field of reefFields) {
      const opened = await field.from(asked, reefTake);
      expect(opened.ok).toBe(true);
      if (opened.ok) values[field.id] = opened.value(site);
    }
    expect(Number(values['ground.reefCover'])).toBeGreaterThan(20);
    expect(values['ground.reefZone']).toBe('coral-reef');
    expect(Number(values['ground.reefGlow'])).toBeGreaterThan(0);

    const ventTake = makeTake(mockWater({ depthM: 2200, warmthK: 275.5, ventActive: true, ventStrength: 0.85 }));
    const ventZone = await reefFields.find(f => f.id === 'ground.reefZone')!.from(asked, ventTake);
    expect(ventZone.ok).toBe(true);
    if (ventZone.ok) expect(ventZone.value(site)).toBe('hydrothermal-vent');
  });

  it('answers all reef verb actions deterministically and reports doctor status cleanly', async () => {
    const reefTake = makeTake(mockWater({ depthM: 7.5, warmthK: 299.5 }));
    const kindsDefault = await reefAsked({
      args: ['kinds'], flags: {}, seed: 7, how, moment: steps(0), address: null, take: reefTake,
    });
    expect(kindsDefault.ok).toBe(true);
    if (kindsDefault.ok && 'stonyCorals' in kindsDefault.value) {
      expect(kindsDefault.value.stonyCorals.length).toBe(19);
      expect(kindsDefault.value.benthicLife.length).toBe(23);
      expect(kindsDefault.value.fishCount).toBe(19);
      expect(kindsDefault.value.imaginedKinds.length).toBe(0);
    }

    const kindsImagined = await reefAsked({
      args: ['kinds'], flags: { imagined: '1', star: '4200', gravity: '13' }, seed: 7, how, moment: steps(0), address: null, take: reefTake,
    });
    expect(kindsImagined.ok).toBe(true);
    if (kindsImagined.ok && 'imaginedKinds' in kindsImagined.value) {
      expect(kindsImagined.value.imaginedKinds.length).toBeGreaterThanOrEqual(4);
    }

    const atA = await reefAsked({
      args: ['at', address], flags: { lat: '12', lon: '45' }, seed: 19, how, moment: steps(86400), address, take: reefTake,
    });
    const atB = await reefAsked({
      args: ['at', address], flags: { lat: '12', lon: '45' }, seed: 19, how, moment: steps(86400), address, take: reefTake,
    });
    expect(atA).toEqual(atB);
    expect(atA.ok).toBe(true);
    if (atA.ok && 'coralCoverPct' in atA.value) {
      expect(atA.value.community).toBe('coral-reef');
      expect(atA.value.coralCoverPct).toBeGreaterThan(20);
    }

    const whyRes = await reefAsked({
      args: ['why', address], flags: {}, seed: 19, how, moment: steps(86400), address, take: reefTake,
    });
    expect(whyRes.ok).toBe(true);
    if (whyRes.ok && 'causes' in whyRes.value) {
      expect(whyRes.value.causes.length).toBeGreaterThan(1);
    }

    const picRes = await reefAsked({
      args: ['picture', address], flags: { night: '1' }, seed: 19, how, moment: steps(43200), address, take: reefTake,
    });
    expect(picRes.ok).toBe(true);
    if (picRes.ok && 'emission' in picRes.value) {
      expect(picRes.value.stats.volumeCount).toBeGreaterThanOrEqual(1);
      expect(picRes.value.stats.pointCount).toBeGreaterThan(10);
      expect(picRes.value.emission.fluorescenceWatts).toBeGreaterThan(0);
    }

    const proofRes = await reefAsked({
      args: ['proof'], flags: { world: '1', scenario: 'mid-day-healthy', far: '4' }, seed: 19, how, moment: steps(0), address: null, take: reefTake,
    });
    expect(proofRes.ok).toBe(true);
    if (proofRes.ok && 'worlds' in proofRes.value) {
      expect(proofRes.value.worlds.length).toBe(1);
      expect(proofRes.value.worlds[0]!.world.allSea).toBe(true);
      expect(proofRes.value.worlds[0]!.shots.length).toBe(1);
    }
    const badScenarioRes = await reefAsked({
      args: ['proof'], flags: { world: '1', scenario: 'nonexistent' }, seed: 19, how, moment: steps(0), address: null, take: reefTake,
    });
    expect(badScenarioRes.ok).toBe(false);

    const missingRes = await reefAsked({
      args: ['at'], flags: {}, seed: 19, how, moment: steps(0), address: null, take: reefTake,
    });
    expect(missingRes.ok).toBe(false);

    const docReady = await reefDoctor({ seed: 1, address: null, moment: steps(0), how });
    const docLate = await reefDoctor({ seed: 1, address, moment: steps(0), how }, makeTake(null));
    const docHealthy = await reefDoctor({ seed: 1, address, moment: steps(0), how }, reefTake);
    expect(docReady.state).toBe('healthy');
    expect(docLate.state).toBe('late');
    expect(docLate.says).toContain('not in yet');
    expect(docHealthy.state).toBe('healthy');
  });

  it('passes every Almagest static rule, slop, comment, plug, failure, light-law, and structure check with zero breaches', () => {
    const root = process.cwd();
    const reefDir = join(root, 'src/makers/life/reef');
    const files = new Map<string, string>();
    for (const entry of readdirSync(reefDir)) {
      if (!entry.endsWith('.ts') && !entry.endsWith('.wgsl')) continue;
      const rel = `src/makers/life/reef/${entry}`;
      files.set(rel, readFileSync(join(reefDir, entry), 'utf8'));
    }
    for (const rel of ['src/makers/life/fauna/reef/stuff.ts', 'src/makers/life/fauna/reef/shapes.ts']) {
      files.set(rel, readFileSync(join(root, rel), 'utf8'));
    }

    const ruleViolations = places(files, { bytes: 0, files: [], violations: [] }, files);
    const slopViolations = [...files.entries()].flatMap(([file, text]) => slopPlaces(file, text, new Set()));
    const dupViolations = repeatedPlaces(files);
    const structViolations = folderPlaces(files).filter(
      v => v.file.startsWith('src/makers/life/reef') || v.file.startsWith('src/makers/life/fauna/reef'),
    );

    expect(ruleViolations).toEqual([]);
    expect(slopViolations).toEqual([]);
    expect(dupViolations).toEqual([]);
    expect(structViolations).toEqual([]);

    const synthFiles = new Map([
      ...files,
      ['src/app/main.ts', "import '../makers/life/reef/plug';\n"],
    ]);
    const plugGraph = barePage(synthFiles);
    expect(plugGraph.files).toContain('src/makers/life/reef/tools.ts');
    for (const file of ['trace.wgsl', 'shader.ts', 'layout.ts', 'film.ts']) {
      expect(files.has('src/makers/life/reef/' + file)).toBe(false);
    }
    expect(plugGraph.violations).toEqual([]);
    expect(worldOfKinds(synthFiles).violations).toEqual([]);
  });
});
