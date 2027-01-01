import { withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { isTypedArray } from 'node:util/types';
import { valueOf } from '../../../../names/value';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { firstStars } from '../../../../../../src/engine/render/web/galaxy-work';
import { drawnParams } from '../../../../../../src/makers/cosmos/galaxy/catalogue/census-drawn';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { proceduralParamsFromRecord, recordFromCensusGalaxy, recordFromProceduralParams } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { stellarBudget } from '../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { buildGalaxyScene, groupMembers } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { groupFlow, groupPaths } from '../../../../../../src/makers/cosmos/galaxy/sim/group';
import { MERGER_TIME_UNIT_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/dynamics/collisions';
import { galaxyIn } from '../../../../../../src/session/galaxy/frame';
import { tiered } from '../../../../../../src/session/galaxy/scene';
import { drawnSeed } from '../../../../../../src/universe/address';
import { openCatalogue } from '../../../../../../src/universe/catalogue';
import { showcase } from '../../../../../../src/universe/census/population';
import type { Address } from '../../../../../../src/universe/interface';
import scenes from '../../../../../../src/universe/scenes.json';
import { keyOf } from '../../../../../../src/universe/rows';

function print(value: unknown) {
  const encoded = JSON.stringify(value, (_, v: unknown) => {
    if (typeof v === 'bigint') return String(v);
    if (isTypedArray(v)) return [...v];
    return v instanceof DataView ? [] : v;
  });
  return createHash('sha256').update(encoded).digest('hex').slice(0, 16);
}
const DISCS = Array.from({ length: 80 }, (_, i) => valueOf(showcase(i))).filter(g => g.bulge < 0.5).slice(0, 10);
const GROUPS = [[3, 5], [4, 1234], [3, 77]] as const;

function group(members: number, seed: number) {
  const paths = groupPaths(groupMembers({ ...PRESETS.spiral, seed, groupMembers: members }), seed);
  return [paths, ...[600, 2000].flatMap(myr => paths.frames.map((_, m) => groupFlow(paths, m, myr / MERGER_TIME_UNIT_MYR)))];
}

function handedToDrawing(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, params] of Object.entries(PRESETS)) out[`preset ${name}`] = print(params);
  DISCS.forEach((g, i) => { out[`census disc ${i}`] = print(drawnParams(g)); });
  for (const [members, seed] of GROUPS) out[`group of ${members}, seed ${seed}`] = print(group(members, seed));
  return out;
}

describe('the accepted look', () => {
  // source: exp/one without the retired AGN cone field, whose legacy value was 30 degrees.
  // source: the exact arithmetic of e62d8564f moved no number of these discs by more than a part in 10^14, and the pulls in the groups by at most six millionths of the strongest
  // source: feb5f1ea3 weighs the swept gas of a bar on the grid of its disc; the dust of the six barred ones of these ten discs moved by 3.4e-6 at most, and nothing else of them
  it('hands the accepted values to drawing', () => {
    expect(DISCS).toHaveLength(10);
    expect(handedToDrawing()).toMatchInlineSnapshot(`
      {
        "census disc 0": "c40dcb17bd824267",
        "census disc 1": "18f92969581bd9cc",
        "census disc 2": "363647f4ace532dd",
        "census disc 3": "c029f5d998cf6180",
        "census disc 4": "1bf63b3ba11ce235",
        "census disc 5": "d329a5e6700a8f3d",
        "census disc 6": "4b723da30aaf6016",
        "census disc 7": "8d090b33d2fca341",
        "census disc 8": "5317862104cd3b82",
        "census disc 9": "c87f9d8f255a59f8",
        "group of 3, seed 5": "37f11cdcee72589c",
        "group of 3, seed 77": "fd265b38bbf12595",
        "group of 4, seed 1234": "3afe01ea9ddad36b",
        "preset antennae_merger": "d15547f170ce1c4f",
        "preset barred": "2c3447d835e4b55a",
        "preset cartwheel_ring": "dc0aa0794edea2b3",
        "preset clumpy_vdi": "327409e5b928c40e",
        "preset dwarf_irr": "c8d4e085e7c72a2c",
        "preset edge_on": "8d12792827c75018",
        "preset einstein_lens": "df5d19c2a12b3a58",
        "preset elliptical": "57238a7406a57575",
        "preset flocculent": "0dea738117af9739",
        "preset jellyfish_rps": "575f6e7c539144f6",
        "preset polar_ring": "24ee32571a400c5c",
        "preset quenched_s0": "f753cdfd6479224d",
        "preset ring12": "1e29cb885109946a",
        "preset spiral": "523ae07e60684220",
        "preset tidal_shells": "b0d16d837df3fb04",
      }
    `);
  });
  it('is what the laws hand on for a preset', () => {
    for (const [name, params] of Object.entries(PRESETS)) expect(proceduralParamsFromRecord(recordFromProceduralParams(params)), name).toEqual(withGenerator(params, 'measured'));
  });
  it('is what the laws hand on for a census disc', () => {
    for (const g of DISCS.slice(0, 3)) {
      const seed = 1 + (g.name.lo % 99999), record = recordFromCensusGalaxy(g, seed, 'record/census');
      expect(openGalaxyLaws(record).params).toEqual(drawnParams(g));
      expect(record.shape.unevenStrength).toBe(g.uneven);
    }
  });
  it('keeps the drawing and census budgets in a standalone galaxy law record', () => {
    for (const galaxy of DISCS) {
      const seed = 1 + (galaxy.name.lo % 99999);
      const record = recordFromCensusGalaxy(galaxy, seed, 'record/census');
      const params = proceduralParamsFromRecord(record);
      expect(params).toEqual(drawnParams(galaxy));
      expect(record.shape.winding).toBe(params.winding);
      expect(record.shape.barAngleDeg).toBe(params.barAngleDeg);
      expect(stellarBudget(params).stellarMass / galaxy.stars).toBeCloseTo(1, 12);
      expect(params.intrinsicLum1e6LsunR * 1e6 / galaxy.light.r).toBeCloseTo(1, 12);
    }
  });
  it('keeps the same budget when the spiral, barred group and merger open into first stars', () => {
    const sky = openCatalogue({ seed: 1 });
    const root = universeFrame();
    for (const name of ['group', 'compact-group', 'merger']) {
      const scene = scenes.find(item => item.name === name)!;
      const { record, params } = valueOf(galaxyIn(sky, root, scene.at as Address));
      const { address, galaxy } = record;
      const laws = recordFromCensusGalaxy(galaxy, drawnSeed(1, address), keyOf(address));
      expect(tiered(proceduralParamsFromRecord(laws), params.qualityTier), name).toEqual(params);
      expect(galaxy.kind, name).toBe(scene.numbers.kind);
      const parts = buildGalaxyScene(params).galaxies;
      expect(parts, name).toHaveLength(name === 'merger' ? 2 : 1);
      const stars = parts.reduce((mass, part) => mass + stellarBudget(part.spec.params).stellarMass, 0);
      const light = parts.reduce((total, part) => total + part.spec.params.intrinsicLum1e6LsunR * 1e6, 0);
      expect(stars / galaxy.stars, name).toBeCloseTo(1, 12);
      expect(light / galaxy.light.r, name).toBeCloseTo(1, 12);
      const { places } = firstStars(params);
      expect(places.length, name).toBeGreaterThan(0);
      expect(places.every(Number.isFinite), name).toBe(true);
    }
  });
});
