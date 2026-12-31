import { join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extragalacticUvIonisingRatePerS, webBetweenAt, type WebPlaceInput } from '../../../../../../src/makers/cosmos/galaxy/laws/structure/between';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { galaxyAt } from '../../../../../../src/makers/cosmos/galaxy/laws/place';
import { MILKY_WAY_RECORD, USUAL_SPIRAL_RECORD, proceduralParamsFromRecord, recordFromProceduralParams } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { shapeFromCauses, tidalIndexFromNeighbours } from '../../../../../../src/makers/cosmos/galaxy/laws/structure/shape';
import { buildMeetingParcelGrid, meetingGridAt, sampleMeetingMatter } from '../../../../../../src/makers/cosmos/galaxy/laws/local/parcels';
import { openMeetingContext, starAtMeetingMoment } from '../../../../../../src/makers/cosmos/galaxy/laws/structure/meetings';
import { withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { unevenOfBulge } from '../../../../../../src/universe/census/galaxy';
import { steps, YEAR_S } from '../../../../../../src/universe/time/clock';
import { ordinaryMatterShare as OB, matterShare as OM } from '../../../../../../src/core/physics/cosmology/numbers';

describe('shape from causes', () => {
  const causes = USUAL_SPIRAL_RECORD.causes;
  it('is the same from the same causes and seed', () => expect(shapeFromCauses(causes, 4)).toEqual(shapeFromCauses(causes, 4)));
  it('makes a disc larger with more spin, and warps more beside a neighbour', () => {
    expect(shapeFromCauses({ ...causes, spinLambda: 0.07 }, 4).discScaleKpc).toBeGreaterThan(shapeFromCauses({ ...causes, spinLambda: 0.02 }, 4).discScaleKpc);
    const near = [{ address: 'n', massRatio: 0.5, distanceKpc: 20, direction: [1, 0, 0] as const }];
    expect(tidalIndexFromNeighbours(3, near)).toBeGreaterThan(0);
    const mean = (neighbours: typeof near) => Array.from({ length: 80 }, (_, s) => shapeFromCauses({ ...causes, neighbours }, s).warpAngleDeg).reduce((a, b) => a + b, 0);
    expect(mean(near)).toBeGreaterThan(mean([]));
  });
  it('leaves discs uneven at the measured strength, and spheroids even', () => {
    expect(unevenOfBulge(0.2)).toBe(1);
    expect(unevenOfBulge(0.97)).toBe(0);
  });
});

describe('a preset as a record', () => {
  it('gives the parts of the preset back, by the measured laws', () => {
    for (const given of [PRESETS.spiral, PRESETS.antennae_merger]) expect(proceduralParamsFromRecord(recordFromProceduralParams(given))).toEqual(withGenerator(given, 'measured'));
  });
});

describe('galaxies that are meeting', () => {
  it('carries deformation and relaxation into the same grid as the dust mass', () => {
    const params = { ...PRESETS.antennae_merger, mTime: 24 };
    const meeting = openMeetingContext('record/meeting', params.seed, params);
    const grid = buildMeetingParcelGrid(meeting, meeting.referenceMoment);
    const settled = [...grid.cells].find(([, cell]) => cell.dustMassMsun > 0 && cell.relaxSum > .9 * cell.weight);
    expect(settled).toBeDefined();
    const [key, cell] = settled!;
    const [x, y, z] = key.split('/').map(value => (Number(value) + .5) * grid.cellKpc);
    const read = sampleMeetingMatter(grid, [x!, y!, z!]);
    expect(read.relaxedShare).toBeCloseTo(cell.relaxSum / cell.weight, 12);
    expect(read.stretch).toBeCloseTo(cell.stretchSum / cell.weight, 12);
    expect([...grid.cells.values()].some(cell => cell.stretchSum > 1.5 * cell.weight)).toBe(true);
    expect([...grid.cells.values()].reduce((sum, cell) => sum + cell.dustMassMsun, 0) / grid.totalDustMsun).toBeCloseTo(1, 10);
  });
  it('shares parcel samples at a moment and recomputes them when time changes', () => {
    const laws = openGalaxyLaws(recordFromProceduralParams(PRESETS.antennae_merger, 'record/meeting'));
    const now = laws.record.referenceMoment;
    const grid = meetingGridAt(laws, now);
    expect(grid).not.toBeNull();
    expect(meetingGridAt(laws, now)).toBe(grid);
    const later = meetingGridAt(laws, now + steps(1e6 * YEAR_S));
    expect(later).not.toBe(grid);
    expect(meetingGridAt(laws, now)?.totalGasMsun).toBe(grid?.totalGasMsun);
  });
  it('has the gas where the tides have put it', () => {
    const merger = openGalaxyLaws(recordFromProceduralParams(PRESETS.antennae_merger, 'record/meeting'));
    const laws = openGalaxyLaws(recordFromProceduralParams(PRESETS.antennae_merger, 'record/meeting'));
    expect(laws.meeting).not.toBeNull();
    const r = galaxyAt(merger, [200, 200, 0]);
    if (!r.ok) throw new Error(r.error.kind);
    expect(r.value.gas.molecularMsunPc3 + r.value.gas.coldNeutralMsunPc3).toBe(0);
  });
  it('keeps each star\'s address while the tides carry it, the same jumped to as before', () => {
    const laws = openGalaxyLaws(recordFromProceduralParams(PRESETS.antennae_merger, 'record/meeting'));
    const star = { galaxyAddress: 'record/meeting', progenitorIndex: 1, starPlace: [3, 4, 5, 6, 7] as const, canonicalPositionScene: [0.9, 0.2, 0] as const };
    const at = (myr: number) => { const r = starAtMeetingMoment(laws.meeting!, star, steps(myr * 1e6 * 31557600)); if (!r.ok) throw new Error(r.error.kind); return r.value; };
    const now = at(0), later = at(200);
    at(-100);
    expect(later.address).toBe(now.address);
    expect(later.seed).toBe(now.seed);
    expect(later.positionKpc).not.toEqual(now.positionKpc);
    expect(at(200)).toEqual(later);
    expect(starAtMeetingMoment(laws.meeting!, { ...star, progenitorIndex: 7 }, 0n)).toMatchObject({ ok: false, error: { kind: 'not-found' } });
  });
});

describe('between galaxies', () => {
  const place = (matterOverMean: number, more: Partial<WebPlaceInput> = {}) => {
    const r = webBetweenAt({ pointMpc: [0, 0, 0], matterOverMean, shape: '', redshiftZ: 0, linearGrowth: 1, firstOrderPullMpc: [1, 0, 0], ...more });
    if (!r.ok) throw new Error(r.error.kind);
    return r.value;
  };
  it('has the baryons\' share of the matter as gas', () => {
    const s = place(3);
    expect(s.gas.totalMsunMpc3 / (s.gas.totalMsunMpc3 + s.darkMatterMsunMpc3)).toBeCloseTo(OB / OM, 9);
    expect(s.gas.atomicMsunMpc3 + s.gas.ionisedMsunMpc3 + s.gas.molecularMsunMpc3).toBeCloseTo(s.gas.totalMsunMpc3, 0);
  });
  it('is warmer and richer in a cluster than in a void', () => {
    const empty = place(0.2), cluster = place(200, { nearestCluster: { haloMassMsun: 6e14, distanceMpc: 0.2 } });
    expect(empty.environment).toBe('void'); expect(empty.warmthK).toBeLessThan(1e4);
    expect(cluster.warmthK).toBeGreaterThan(2e7);
    expect(cluster.metallicitySolarRatio).toBeGreaterThan(0.2);
    expect(cluster.magneticFieldMicroG).toBeGreaterThan(empty.magneticFieldMicroG);
  });
  it('is lit hardest near redshift two, as the sky\'s own ultraviolet is', () => {
    expect(extragalacticUvIonisingRatePerS(2.5)).toBeGreaterThan(5 * extragalacticUvIonisingRatePerS(0));
    expect(extragalacticUvIonisingRatePerS(8)).toBeLessThan(extragalacticUvIonisingRatePerS(2.5) / 10);
  });
});

describe('no held-out galaxy', () => {
  it('is named anywhere in the laws', () => {
    const folder = new URL('../../../../../../src/makers/cosmos/galaxy/laws/', import.meta.url);
    const source = readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
      .join('\n');
    const text = source + JSON.stringify(MILKY_WAY_RECORD, (_, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(text).not.toMatch(/NGC ?(628|1300|891|3351|4321|2403|4676|5457|5907|4736|5474)\b|\bM ?(101|63|81|82|83|94|104)\b/);
  });
});
