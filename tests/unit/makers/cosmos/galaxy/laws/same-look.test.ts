import { isTypedArray } from 'node:util/types';
import { valueOf } from '../../../../names/value';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { drawnParams } from '../../../../../../src/makers/cosmos/galaxy/catalogue/census-drawn';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { proceduralParamsFromRecord, recordFromCensusGalaxy, recordFromProceduralParams } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { groupMembers } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { groupFlow, groupPaths } from '../../../../../../src/makers/cosmos/galaxy/sim/group';
import { MERGER_TIME_UNIT_MYR } from '../../../../../../src/makers/cosmos/galaxy/sim/merger/dynamics/collisions';
import { showcase } from '../../../../../../src/universe/census/population';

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
  it('is handed to drawing bit for bit as on exp/one', () => {
    expect(DISCS).toHaveLength(10);
    expect(handedToDrawing()).toMatchInlineSnapshot(`
      {
        "census disc 0": "b317eac6e2dfd230",
        "census disc 1": "e4630627c5e67bcb",
        "census disc 2": "7cc503df0d697efe",
        "census disc 3": "8116f81fa03e27a5",
        "census disc 4": "eecd4a0eb774b21e",
        "census disc 5": "1685e420970385d1",
        "census disc 6": "ce65a81d353f4baf",
        "census disc 7": "b20021d98160ce29",
        "census disc 8": "dac0e4982a6f09b7",
        "census disc 9": "7fe951082e87f062",
        "group of 3, seed 5": "fc44a946bd59b041",
        "group of 3, seed 77": "3ba406c472da2838",
        "group of 4, seed 1234": "cd5b78a41b719ae3",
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
        "preset quenched_s0": "e48cbe2ba9a2bd70",
        "preset ring12": "1e29cb885109946a",
        "preset spiral": "523ae07e60684220",
        "preset tidal_shells": "b0d16d837df3fb04",
      }
    `);
  }, 120000);
  it('is what the laws hand on for a preset', () => {
    for (const [name, params] of Object.entries(PRESETS)) expect(proceduralParamsFromRecord(recordFromProceduralParams(params)), name).toEqual(params);
  });
  it('is what the laws hand on for a census disc', () => {
    for (const g of DISCS.slice(0, 3)) {
      const seed = 1 + (g.name.lo % 99999), record = recordFromCensusGalaxy(g, seed, 'record/census');
      expect(openGalaxyLaws(record, { censusGalaxy: g }).params).toEqual(drawnParams(g));
      expect(record.shape.unevenStrength).toBe(0);
    }
  });
});
