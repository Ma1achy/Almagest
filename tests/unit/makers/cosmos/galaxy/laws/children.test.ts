import { beforeAll, describe, expect, it } from 'vitest';
import { stellarBudget } from '../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { nebulaeAt } from '../../../../../../src/makers/cosmos/galaxy/laws/nebulae';
import { MILKY_WAY_RECORD, USUAL_SPIRAL_RECORD, recordFromCensusGalaxy, recordFromProceduralParams } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { memberCount, memberStar, structuresAt } from '../../../../../../src/makers/cosmos/galaxy/laws/structure/structures';
import type { GalaxyLawRecord, GalaxyStructureChild, NebulaChildRecord, StructureChildKind } from '../../../../../../src/makers/cosmos/galaxy/laws/types';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { steps } from '../../../../../../src/universe/time/clock';
import { LEAST } from '../../../../../../src/universe/catalogue/hosts';
import { family, momentAt } from '../../../../../../src/universe/catalogue/members';
import { child } from '../../../../../../src/universe/census/chance';
import { formation } from '../../../../../../src/universe/census/formation';
import { pathOf } from '../../../../../../src/universe/census/population';

const myr = (n: number) => steps(n * 1e6 * 31557600);
const structures = (record: GalaxyLawRecord, kind: StructureChildKind, at = 0n): readonly GalaxyStructureChild[] => {
  const r = structuresAt(openGalaxyLaws(record), at, [kind]);
  if (!r.ok) throw new Error(r.error.kind);
  return r.value;
};

describe('nebulae as children of a galaxy', () => {
  const laws = openGalaxyLaws(USUAL_SPIRAL_RECORD);
  let all: readonly NebulaChildRecord[] = [];
  beforeAll(() => {
    const r = nebulaeAt(laws, 0n, ['hii-region', 'wind-bubble', 'supernova-remnant', 'dark-cloud']);
    if (!r.ok) throw new Error(r.error.kind);
    all = r.value;
  });
  const of = (kind: string) => all.filter(x => x.kind === kind);

  it('has an address and a parent for each, none twice', () => {
    expect(new Set(all.map(x => x.address)).size).toBe(all.length);
    for (const x of all) {
      expect(x.parentAddress.startsWith(`${laws.record.address}/complex/`)).toBe(true);
      expect(x.radiusPc).toBeGreaterThan(0);
      expect(Number.isFinite(x.positionKpc[0])).toBe(true);
    }
    for (const kind of ['hii-region', 'supernova-remnant', 'dark-cloud'] as const) expect(of(kind).length, kind).toBeGreaterThan(20);
  });
  it('dates each from its cause', () => {
    for (const x of all) expect(x.birthMoment! < 0n || x.ageMyr === 0).toBe(true);
    for (const x of of('supernova-remnant')) expect(x.ageMyr).toBeLessThanOrEqual(0.5);
    for (const x of of('hii-region')) expect(x.ageMyr).toBeLessThan(60);
  });
  it('counts regions by brightness as galaxies are measured to', () => {
    // source: Kennicutt, Edgar & Hodge 1989: dN/dL as L^-2 +- 0.5 in discs.
    const light = of('hii-region').map(x => x.hAlphaErgPerS!), bin = (lo: number) => light.filter(l => l >= lo && l < 10 * lo).length;
    const slope = Math.log10(bin(1e37) / bin(1e36)) - 1;
    expect(slope).toBeLessThan(-1.4); expect(slope).toBeGreaterThan(-2.6);
    const sizes = of('hii-region').map(x => x.radiusPc).sort((a, b) => a - b);
    expect(sizes[sizes.length >> 1]).toBeLessThan(50); expect(sizes[sizes.length - 1]).toBeLessThan(600);
  });
  it('is read from the moment asked, the same jumped to as before', () => {
    const later = nebulaeAt(openGalaxyLaws(USUAL_SPIRAL_RECORD), myr(2), ['supernova-remnant']);
    if (!later.ok) throw new Error(later.error.kind);
    const again = nebulaeAt(openGalaxyLaws(USUAL_SPIRAL_RECORD), myr(2), ['supernova-remnant']);
    expect(again).toEqual(later);
    expect(later.value.map(x => x.address)).not.toEqual(of('supernova-remnant').map(x => x.address));
  });
  it('gives planetary nebulae by the old stars\' mass', () => {
    const r = nebulaeAt(laws, 0n, ['planetary-nebula']);
    if (!r.ok) throw new Error(r.error.kind);
    // source: physics/planetary/population.ts, 4.1e-7 per solar mass.
    expect(r.value.length / stellarBudget(laws.params).stellarMass).toBeCloseTo(4.1e-7, 8);
  });
  it('says what is not in yet', () => {
    expect(nebulaeAt(laws, 0n, ['pillars'])).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
  });
});

describe('clusters, satellites, streams and shells', () => {
  it('has the young clusters of both galaxies of a meeting, where the tides have carried them', () => {
    const record = recordFromProceduralParams(PRESETS.antennae_merger, 'record/meeting'), now = structures(record, 'young-cluster');
    expect(new Set(now.map(x => x.address.split('/complex/')[0]))).toEqual(new Set(['record/meeting/part/0', 'record/meeting/part/1']));
    expect(new Set(now.map(x => x.address)).size).toBe(now.length);
    expect(now.every(x => x.centreKpc.every(Number.isFinite))).toBe(true);
    expect(structures(record, 'young-cluster')).toEqual(now);
    expect(structures(record, 'young-cluster', myr(40)).map(x => x.address)).not.toEqual(now.map(x => x.address));
  });
  it('lists as satellites the very galaxies the catalogue has fallen into the halo', () => {
    const name = child({ hi: 1, lo: 2 }, 3), path = pathOf(name, 2e12, 0), t = momentAt(0).t;
    const formed = formation({ name, path, t });
    const record = recordFromCensusGalaxy(formed.galaxy, 7, '9/0/0/0/0', 0n, { formation: formed });
    const r = structuresAt(openGalaxyLaws(record, { formation: formed }), 0n, ['satellite']);
    if (!r.ok) throw new Error(r.error.kind);
    const members = family(name, path, momentAt(0), LEAST[2]).filter(m => m.slots.length === 1 && m.from!.t < t);
    expect(r.value.length).toBeGreaterThan(2);
    expect(r.value.map(x => x.address).sort()).toEqual(members.map(m => `9/0/0/0/0/satellite/${m.slots[0]}`).sort());
    for (const x of r.value) {
      const m = members.find(q => x.address.endsWith('/' + q.slots[0]))!;
      expect(Math.hypot(...x.centreKpc)).toBeCloseTo(Math.hypot(...m.at) * 1000, 6);
    }
  });
  it('gives the Milky Way the clusters and companions it is measured to have', () => {
    // source: Harris 2010: 157 globular clusters. SAGA: a handful of companions down to 1e7 Msun, more below.
    const globular = structures(MILKY_WAY_RECORD, 'globular-cluster'), satellite = structures(MILKY_WAY_RECORD, 'satellite');
    expect(globular.length).toBeGreaterThan(80); expect(globular.length).toBeLessThan(250);
    expect(satellite.length).toBeGreaterThan(2); expect(satellite.length).toBeLessThan(20);
    expect(new Set(globular.map(x => x.address)).size).toBe(globular.length);
  });
  it('keeps their addresses and moves them with the clock', () => {
    const now = structures(MILKY_WAY_RECORD, 'globular-cluster'), then = structures(MILKY_WAY_RECORD, 'globular-cluster', myr(30));
    expect(then.map(x => x.address)).toEqual(now.map(x => x.address));
    expect(then[3]!.centreKpc).not.toEqual(now[3]!.centreKpc);
    expect(Math.hypot(...then[3]!.centreKpc)).toBeCloseTo(Math.hypot(...now[3]!.centreKpc), 8);
  });
  it('gives each its stars by number, keeping its mass and light', () => {
    const cluster = structures(MILKY_WAY_RECORD, 'globular-cluster')[0]!, count = memberCount(cluster);
    const some = 20000, step = count / some;
    let mass = 0, light = 0, near = 0;
    for (let i = 0; i < some; i++) {
      const r = memberStar(cluster, Math.floor(i * step));
      if (!r.ok) throw new Error(r.error.kind);
      mass += r.value.massMsun; light += r.value.lightLsunR;
      if (Math.hypot(...r.value.positionKpc.map((v, k) => v - cluster.centreKpc[k]!)) * 1000 < cluster.halfLightPc) near++;
      expect(r.value.parentAddress).toBe(cluster.address);
    }
    expect(mass * step / cluster.stellarMassMsun).toBeGreaterThan(0.9); expect(mass * step / cluster.stellarMassMsun).toBeLessThan(1.1);
    expect(light * step / cluster.lightLsunR).toBeGreaterThan(0.7); expect(light * step / cluster.lightLsunR).toBeLessThan(1.3);
    expect(near / some).toBeGreaterThan(0.4); expect(near / some).toBeLessThan(0.6);
    expect(memberStar(cluster, 7)).toEqual(memberStar(cluster, 7));
    expect(memberStar(cluster, count)).toMatchObject({ ok: false, error: { kind: 'not-found' } });
  });
  it('lights young clusters that are the parents of the regions', () => {
    const own = openGalaxyLaws(USUAL_SPIRAL_RECORD);
    const clusters = structuresAt(own, 0n, ['young-cluster']), regions = nebulaeAt(own, 0n, ['hii-region']);
    if (!clusters.ok || !regions.ok) throw new Error('no census');
    const known = new Set(clusters.value.map(x => x.address));
    for (const r of regions.value) expect(known.has(r.parentAddress)).toBe(true);
  });
  it('has streams of small meetings and shells of plunges into spheroids, and none without', () => {
    const met = (record: GalaxyLawRecord, massRatio: number, radiality: number): GalaxyLawRecord => ({ ...record,
      causes: { ...record.causes, lastMeeting: { timeOffsetGyr: -1, massRatio, gasShare: 0.1, radiality, tiltDeg: 30 } } });
    expect(structures(MILKY_WAY_RECORD, 'stream')).toEqual([]);
    const stream = structures(met(MILKY_WAY_RECORD, 0.05, 0.4), 'stream')[0]!;
    expect(stream.spineKpc).toHaveLength(24);
    const run = (s: GalaxyStructureChild) => s.spineKpc!.slice(1).reduce((a, p, i) => a + Math.hypot(...p.map((v, k) => v - s.spineKpc![i]![k]!)), 0);
    expect(run(structures(met(MILKY_WAY_RECORD, 0.05, 0.4), 'stream', myr(500))[0]!)).toBeGreaterThan(run(stream));
    const elliptical = { ...MILKY_WAY_RECORD, causes: { ...MILKY_WAY_RECORD.causes, bulgeShare: 0.95 } };
    const shells = structures(met(elliptical, 0.15, 0.9), 'shell');
    expect(shells.length).toBeGreaterThan(2);
    for (let i = 1; i < shells.length; i++) {
      expect(shells[i]!.radiusKpc).toBeLessThan(shells[i - 1]!.radiusKpc);
      expect(shells[i]!.plungeAxis![0] * shells[i - 1]!.plungeAxis![0]).toBeLessThanOrEqual(0);
    }
    expect(structures(met(MILKY_WAY_RECORD, 0.15, 0.9), 'shell')).toEqual([]);
  });
});
