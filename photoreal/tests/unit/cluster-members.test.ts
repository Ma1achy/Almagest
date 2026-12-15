import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { metaArchetype } from '../../src/photometric/generated/abi';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, Word } from '../../src/photometric/types';
import { clusterMemberLuminosities, OB_MEMBERS } from '../../src/photometric/subsystems/star-clusters';

const softplus = (x: number) => (x > 20 ? x : Math.log1p(Math.exp(x)));

describe('young cluster members', () => {
  it('ranks the brightest stars below the cluster total', () => {
    for (const lum of [1e-4, 1e-2, 0.1, 1, 30]) {
      for (const age of [6, 6.8, 7.8]) {
        const l = clusterMemberLuminosities(lum, age);
        const sum = l.reduce((a, b) => a + b, 0);
        expect(sum).toBeGreaterThan(0);
        // Six stars of an L^-2 function over four decades: at most H6/ln(1e4).
        expect(sum).toBeLessThan(0.27 * lum);
        for (let j = 1; j < OB_MEMBERS; j++) expect(l[j]!).toBeLessThan(l[j - 1]!);
      }
    }
    expect(clusterMemberLuminosities(0, 6.5).every(v => v === 0)).toBe(true);
  });

  it.each(['spiral', 'milky_way'])('conserves each donor\'s light in %s', id => {
    const params = SCENARIO_BY_ID.get(id)!.params;
    const g = generateProceduralSplats(params, { obRootDonorSceneRevision: 'members' });
    const f = g.splats;
    const w = new Uint32Array(f.buffer, f.byteOffset, f.length);
    const lum = (i: number) => softplus(f[i * RADIATIVE_SPLAT_3D_FLOATS + Word.log_amp]!);
    const members = new Map<number, number>();
    const n = f.length / RADIATIVE_SPLAT_3D_FLOATS;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const seed = w[i * RADIATIVE_SPLAT_3D_FLOATS + Word.seed_id]!;
      if (seed < 1 << 22 || seed >= (1 << 22) + (1 << 20)) continue;
      if (metaArchetype(w[i * RADIATIVE_SPLAT_3D_FLOATS + Word.meta]!) !== SplatArchetype.POINT_STAR) continue;
      const rank = Math.floor((seed - (1 << 22)) / OB_MEMBERS);
      members.set(rank, (members.get(rank) ?? 0) + lum(i));
      count++;
    }
    expect(count).toBeGreaterThan(0);
    const donors = g.obRootDonors!;
    expect(donors.length).toBeGreaterThan(0);
    for (const d of donors) {
      const total = lum(d.macroIndex) + (members.get(d.id.candidateIndex) ?? 0);
      expect(total).toBeCloseTo(d.luminosity1e6LsunR, 5);
      expect(Math.abs(total / d.luminosity1e6LsunR - 1)).toBeLessThan(1e-4);
    }
  });
});
