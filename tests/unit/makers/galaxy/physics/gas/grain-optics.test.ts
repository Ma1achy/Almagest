import { describe, expect, it } from 'vitest';
import { bandGrainOptics, grainAlbedo, grainG, grainK } from '../../../../../../src/makers/galaxy/physics/dust/grain';
import { f99Relative } from '../../../../../../src/makers/galaxy/physics/dust/composition';
import { SURVEY_PRESETS, attenuationKLambda, channelGrainOptics, compileBandLut } from '../../../../../../src/makers/galaxy/spectrum/spectra';
import { caseBEmissivity, lineRestUm } from '../../../../../../src/makers/galaxy/physics/gas/light/lines';
import { recombination } from '../../../../../../src/makers/galaxy/physics/gas/light/ionisation';
import { makeDefaultObs } from '../../../../../../src/session/defaults';
import type { ObsState } from '../../../../../../src/makers/galaxy/types';

// The grain model (WD01/D03) against the measured Milky Way average curve
// (Fitzpatrick 1999, R_V = 3.1), per band, for a flat f_nu source.
const BANDS = ['galex.fuv', 'galex.nuv', 'sdss.u', 'sdss.g', 'sdss.r', 'sdss.i', 'sdss.z', 'hst.acs.f435w',
  'hst.acs.f606w', 'hst.acs.f814w', 'hst.acs.f658n', '2mass.j', '2mass.h', '2mass.ks'];

describe('grain-model optics', () => {
  it('is the renderer extinction curve, normalised at V', () => {
    expect(attenuationKLambda(0.55)).toBeCloseTo(1, 3);
    expect(attenuationKLambda(0.2175)).toBeGreaterThan(attenuationKLambda(0.16)); // 2175 A bump
    expect(grainK(0.55, 5.5)).toBeCloseTo(1, 3);
    // Grain growth flattens the curve: k(B) falls with R_V.
    expect(grainK(0.44, 5.5)).toBeLessThan(grainK(0.44, 3.1));
  });

  it('reproduces the Milky Way average extinction curve band by band', () => {
    const rows: string[] = [];
    let worstOpt = 0, worstAll = 0;
    for (const id of BANDS) {
      const o = bandGrainOptics(id);
      if (!o) throw new Error(id);
      // F99 through the same curve, weighted as the grain bake is.
      let w = 0, k = 0;
      for (let l = 0.09; l < 3; l *= 1.002) {
        const t = bandGrainOptics(id) && throughput(id, l);
        if (!t) continue;
        w += t; k += t * f99Relative(l, 3.1);
      }
      const ref = k / w;
      const d = o.k / ref - 1;
      rows.push(`${id} ${o.k.toFixed(3)}/${ref.toFixed(3)} ${(100 * d).toFixed(1)}%`);
      worstAll = Math.max(worstAll, Math.abs(d));
      if (!id.startsWith('galex') && !id.endsWith('.u') && !id.startsWith('2mass')) worstOpt = Math.max(worstOpt, Math.abs(d));
    }
    console.log('grain k vs F99 R_V=3.1:', rows.join('; '));
    // WD01 (fitted to the CCM/F99-era average) differs from F99 by up to 6 %
    // in the optical and ~10 % in NUV and J/H. This records the difference;
    // the audit budget (p99 1 %) is not met by the grain model against F99.
    expect(worstOpt).toBeLessThan(0.07);
    expect(worstAll).toBeLessThan(0.12);
  });

  it('gives Draine (2003) albedo and g, not slider values', () => {
    expect(grainAlbedo(0.55)).toBeGreaterThan(0.6);
    expect(grainAlbedo(0.55)).toBeLessThan(0.75);
    expect(grainG(0.55)).toBeCloseTo(0.54, 1);
    expect(grainG(0.9)).toBeLessThan(grainG(0.45));
    // The old toy curve dipped the albedo at 2175 A; the grain model does not.
    expect(grainAlbedo(0.2175)).toBeGreaterThan(0.4);
  });

  it('scatters film light with the grains\' optics at the emulsion layers', () => {
    // The survey selected before the film keeps its bands in the state.
    const obs = (surveyPreset: 'jwst_miri' | 'galex_uv', filmDevice?: string) => ({ ...makeDefaultObs(), surveyPreset,
      bandIds: [...SURVEY_PRESETS[surveyPreset].bandIds] as [string, string, string], filmDevice }) as ObsState;
    const film = channelGrainOptics(obs('jwst_miri', 'trix'), [21, 11, 7.7]);
    expect(film).toEqual(channelGrainOptics(obs('galex_uv', 'trix'), [.23, .2, .15]));
    const { kExt } = compileBandLut(obs('jwst_miri', 'trix'));
    film.forEach((o, c) => {
      expect(o.k).toBeCloseTo(kExt[c]!, 6);
      expect(o.albedo).toBeGreaterThan(.6);
    });
    expect(channelGrainOptics(obs('jwst_miri'), [21, 11, 7.7])[0].albedo).toBeLessThan(.05);
  });

  it('reddens the Balmer decrement through a foreground screen at the lines own k', () => {
    // E(B-V) = 0.3: Hα/Hβ = 2.86 * 10^(0.4 E(B-V) (k_Hβ - k_Hα) R_V) within 1 %.
    const rV = 1 / (grainK(0.44) - 1);
    const ebv = 0.3, tauV = ebv * rV / 1.0857;
    const r = recombination(1e49, 100, tauV), bare = caseBEmissivity('Ha') / caseBEmissivity('Hb');
    const expected = bare * 10 ** (0.4 * ebv * rV * (grainK(lineRestUm('Hb')) - grainK(lineRestUm('Ha'))));
    expect(Math.abs(r.ha / r.hb / expected - 1)).toBeLessThan(0.01);
  });
});

import curves from '../../../../../../src/makers/galaxy/physics/data/light/filter-curves.json';
function throughput(id: string, um: number) {
  const c = (curves.bands as Record<string, { um: number[]; t: number[]; response: string }>)[id]!;
  if (um <= c.um[0]! || um >= c.um[c.um.length - 1]!) return 0;
  let i = 1;
  while (c.um[i]! < um) i++;
  const u = (um - c.um[i - 1]!) / (c.um[i]! - c.um[i - 1]!);
  return ((1 - u) * c.t[i - 1]! + u * c.t[i]!) / (c.response === 'energy' ? um : 1);
}
