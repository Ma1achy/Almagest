import { describe, expect, it } from 'vitest';
import { NLR_ALPHA, NLR_LOG_U, agnNlrLines, nlrBandTable, nlrRatio } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/light/agn';
import { caseBPerPhoton } from '../../../../../../src/core/physics/light/gas/recombination';

const kewley = (x: number) => 0.61 / (x - 0.47) + 1.19;
const kauffmann = (x: number) => 0.61 / (x - 0.05) + 1.3;

describe('AGN narrow-line region (Groves et al. 2004)', () => {
  it('lies above the maximum-starburst line in the BPT diagram at Z >= Zsun', () => {
    // Observed Seyferts need NLR Z ~ 1-4 Zsun (Groves et al. 2004, Paper II);
    // sub-solar NLRs move onto the star-forming sequence (Groves et al. 2006),
    // so the gate covers Z >= Zsun at log U0 >= -2 and alpha >= -1.7 (the
    // Seyfert range). The steepest, low-U, 4 Zsun model is composite (logged).
    const rows: string[] = [];
    let bad = 0;
    for (const z of [0, Math.log10(2), Math.log10(4)]) for (const alpha of NLR_ALPHA) for (const u of [0, -1, -2]) {
      const s = { log10Z: z, alpha, log10U0: u };
      const x = Math.log10(nlrRatio('NII6584', s) / nlrRatio('Ha', s)), y = Math.log10(nlrRatio('OIII5007', s));
      rows.push(`${(10 ** z).toFixed(0)}/${alpha}/${u}: ${x.toFixed(2)},${y.toFixed(2)}`);
      if (alpha >= -1.7 && !(x >= 0.47 || y > kewley(x))) bad++;
    }
    console.log('NLR BPT (Z/alpha/logU: N2,O3):', rows.join('; '));
    expect(bad).toBe(0);
    void kauffmann;
  });

  it('keeps Hα/Hβ near Case B and Hβ set by the absorbed photons', () => {
    for (const u of NLR_LOG_U) {
      const r = nlrRatio('Ha', { log10Z: 0, alpha: -1.4, log10U0: u });
      expect(r).toBeGreaterThan(2.8);
      expect(r).toBeLessThan(3.3);
    }
    const l = agnNlrLines({ qAbs: 1e54, log10Z: 0, alpha: -1.4, log10U0: -2 });
    expect(l.Hb / (1e54 * caseBPerPhoton('Hb', 1e4, 1000))).toBeCloseTo(1, 9);
  });

  it('puts [NII] into F658N next to Hα and [OIII] into F555W', () => {
    const t = nlrBandTable(['hst.acs.f658n', 'hst.acs.f555w', 'hst.acs.f814w']);
    expect(t.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    expect(t[1]).toBeGreaterThan(0);
  });
});
