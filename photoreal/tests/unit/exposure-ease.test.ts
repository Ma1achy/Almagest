import { describe, expect, it } from 'vitest';
import { defaultSessionState } from '../../src/session/renderer-session';
import { installLook } from '../../src/graph/observe';
import { EASE_RATE, EASE_SETTLE, ExposureEase } from '../../src/photometric/observe/adaptation';
import { meterWeights } from '../../src/photometric/observe/tone';
import { EYE_BANDS, EYE_HA_BANDS } from '../../src/photometric/physics/cones';
import { bandMean, lineFilterWeight } from '../../src/photometric/physics/gas/lines';

const camera = (x: number, extra = {}) => ({ ...defaultSessionState(800, 500).camera, mode: 'fly' as const, flyPos: [x, 0, 0] as [number, number, number], ...extra });

describe('exposure of a developed look in motion', () => {
  it('limits a flight and lets a still take its own reading', () => {
    const ease = new ExposureEase();
    expect(ease.step(0, 's', camera(1))).toBe(Infinity);
    for (let i = 1; i <= 30; i++) expect(ease.step(i/60, 's', camera(1+.01*i))).toBeCloseTo(EASE_RATE/60, 6);
    expect(ease.settling).toBe(true);
    let t = .5, sum = 0;
    while (ease.settling) { t += 1/60; const s = ease.step(t, 's', camera(1.3)); if (Number.isFinite(s)) sum += s; }
    expect(t-.5).toBeLessThan(EASE_SETTLE+.05);
    // Even a four-stop change is over before the limit is lifted.
    expect(sum).toBeGreaterThan(4);
    expect(ease.step(t+1/60, 's', camera(1.3))).toBe(Infinity);
  });

  it('takes a cut, a resize, an edit and a still at once', () => {
    for (const [scene, next, still] of [['s', camera(3), false], ['s', camera(1.01, { width: 900 }), false], ['edit', camera(1.01), false], ['s', camera(1.01), true]] as const) {
      const ease = new ExposureEase();
      ease.step(0, 's', camera(1));
      expect(ease.step(1/60, scene, next, still)).toBe(Infinity);
      expect(ease.settling).toBe(false);
    }
  });

  it('meters boosted hydrogen as if it were not boosted', () => {
    const { obs } = defaultSessionState(800, 500), dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x*b[i]!, 0);
    const plain = meterWeights(obs);
    installLook(obs, 'eye'); expect(meterWeights(obs)).toEqual(plain);
    installLook(obs, 'signature');
    const w = meterWeights(obs), line = (ids: readonly string[], um: number) => ids.map(id => lineFilterWeight(id, um));
    expect(dot(w, line(EYE_HA_BANDS, .6563))).toBeCloseTo(dot(plain, line(EYE_BANDS, .6563)), 6);
    for (const k of [3500, 5000, 10000, 30000]) {
      const star = EYE_BANDS.map(id => bandMean(id, um => 1/(um**3*Math.expm1(14387.769/(um*k)))));
      expect(Math.abs(dot(w, star)/dot(plain, star)-1)).toBeLessThan(.03);
    }
    // H-beta and [O III] stay positive and close.
    for (const um of [.4861, .5007]) expect(Math.abs(dot(w, line(EYE_HA_BANDS, um))/dot(plain, line(EYE_BANDS, um))-1)).toBeLessThan(.45);
  });
});
