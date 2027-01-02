import { describe, it, expect } from 'vitest';
import {
  twelveBandRow,
  bandFromEv,
  gives,
  bandFromHz,
  bandAroundUm,
  type StarCoronaRecord,
  FULL_SPECTRUM_BAND,
  sourcesForPlace,
  TWELVE_BANDS,
  LIGHT_SPEED_M_S,
  bandByName,
} from '../../../../../src/makers/shared/light/index';
import { worldEmitter } from '../../../../../src/makers/shared/light/adapters/emit';
import { umOfNu, NU_MAX, NU_MIN } from '../../../../../src/core/physics/light/spectrum/domain';
import { SUN_KG, SUN_M, SUN_K, AU } from '../../../../../src/universe/systems/record';
import { steps, seconds } from '../../../../../src/universe/time/clock';

describe('whole galaxies against published 12-band totals and continuous wavelength sweep', () => {
  it('matches published Milky Way luminosity totals across the 12 canonical bands', () => {
    const mw = twelveBandRow('sample:galaxy:milky_way', 0n);
    expect(mw.ok).toBe(true);
    if (!mw.ok) return;
    const b = mw.value.bandsWatts;

    const starlightEscapedW = b['near-uv'] + b.visible + b['near-ir'];
    expect(starlightEscapedW).toBeGreaterThan(6e36);
    expect(starlightEscapedW).toBeLessThan(2.5e37);

    const dustIrW = b['mid-ir'] + b['far-ir'] + b.submm;
    expect(dustIrW).toBeGreaterThan(2.5e36);
    expect(dustIrW).toBeLessThan(9e36);

    const xrayW = b['soft-xray'] + b['hard-xray'];
    expect(xrayW).toBeGreaterThan(1.0e32);
    expect(xrayW).toBeLessThan(2.0e33);

    expect(b.gamma).toBeGreaterThan(5e31);
    expect(b.gamma).toBeLessThan(5e32);

    // source: Strong et al. 2010, arXiv:1008.4330 Table 2: 9.12e38 erg/s from 0.1 to 100 GeV; the unknown galaxy spectrum is known to be too bright here (electron bremsstrahlung, see spectrum-emission.test.ts).
    const fermiBand = bandFromEv(1e8, 1e11, 'fermi-gev');
    expect(fermiBand.ok).toBe(true);
    if (fermiBand.ok) {
      const flat = gives('sample:galaxy:milky_way', 0n, fermiBand.value);
      expect(flat.ok && flat.value.totalWatts).toBeGreaterThan(0.5 * 9.12e31);
      expect(flat.ok && flat.value.totalWatts).toBeLessThan(3 * 9.12e31);
    }

    const wide = bandFromHz(1e6, 1e11);
    if (!wide.ok) return;
    const radio = gives('sample:galaxy:milky_way', 0n, wide.value);
    const synchrotronW = radio.ok ? radio.value.parts.find(p => p.name.includes('synchrotron halo'))!.watts : 0;
    // source: Strong et al. 2010, arXiv:1008.4330 Table 2: synchrotron 1 MHz to 100 GHz 2.76e38 erg/s, models 1.48e38 to 3.72e38.
    expect(synchrotronW).toBeGreaterThan(1.48e31);
    expect(synchrotronW).toBeLessThan(2 * 3.72e31);
  });

  it('answers every wavelength choice from 100 Hz to 1e20 eV for spiral, elliptical, merger and active nucleus', async () => {
    const archetypes = ['sample:galaxy:spiral', 'sample:galaxy:elliptical', 'sample:galaxy:merger', 'sample:galaxy:active_nucleus'] as const;
    const logMin = Math.log10(umOfNu(NU_MAX));
    const logMax = Math.log10(umOfNu(NU_MIN));

    for (let i = 0; i <= 16; i++) {
      await new Promise(done => setImmediate(done));
      const um = 10 ** (logMin + (i / 16) * (logMax - logMin));
      for (const widthLn of [0.04, 0.35, 1.8]) {
        const band = bandAroundUm(um, widthLn, `sweep-${i}-${widthLn}`);
        expect(band.ok).toBe(true);
        if (!band.ok) continue;

        for (const arch of archetypes) {
          const g = gives(arch, 0n, band.value);
          expect(g.ok, `${arch} at ${um} um`).toBe(true);
          if (!g.ok) continue;
          expect(Number.isFinite(g.value.totalWatts)).toBe(true);
          if (g.value.totalWatts === 0) {
            expect(g.value.darkBecause?.startsWith('Dark, because ')).toBe(true);
          } else {
            expect(g.value.parts.length).toBeGreaterThan(0);
          }
        }
      }
    }

    const elliptical = twelveBandRow('sample:galaxy:elliptical', 0n);
    const merger = twelveBandRow('sample:galaxy:merger', 0n);
    const agn = twelveBandRow('sample:galaxy:active_nucleus', 0n);
    expect(elliptical.ok && merger.ok && agn.ok).toBe(true);
    if (!elliptical.ok || !merger.ok || !agn.ok) return;

    expect(merger.value.bandsWatts['far-ir']).toBeGreaterThan(50 * elliptical.value.bandsWatts['far-ir']);
    expect(agn.value.bandsWatts['hard-xray']).toBeGreaterThan(100 * elliptical.value.bandsWatts['hard-xray']);
    expect(agn.value.bandsWatts.radio).toBeGreaterThan(50 * elliptical.value.bandsWatts.radio);
  });
});

describe('place sources, contact eclipses, retarded dating and late light echoes', () => {
  const sun: StarCoronaRecord = {
    kind: 'stars-and-corona',
    address: 'sol',
    seed: 1,
    massKg: SUN_KG,
    radiusM: SUN_M,
    temperatureK: SUN_K,
    rotationDayS: 25.4 * 86400,
    ageGyr: 4.6,
    metalsDex: 0,
  };

  it('keeps total irradiance invariant across maxStrong splits and eclipses hidden sources via contact', () => {
    const full = FULL_SPECTRUM_BAND;
    const moonBlocking = sourcesForPlace({
      observerPositionM: [0, 0, 0],
      moment: steps(1000),
      band: full,
      candidates: [
        { id: 'sun', address: sun, positionAt: [AU, 0, 0], radiusM: SUN_M },
        {
          id: 'moon',
          address: worldEmitter({
            address: 'luna',
            seed: 2,
            worldMake: 'rock',
            massKg: 7.34e22,
            radiusM: 1.7374e6,
            warmthK: 220,
            pressurePa: 0,
            rotationDayS: 27.3 * 86400,
            ageGyr: 4.5,
            starTemperatureK: SUN_K,
            starRadiusM: SUN_M,
            starDistanceM: AU,
          }),
          positionAt: [3.7e8, 0, 0],
          radiusM: 1.85e6,
          sunDir: [1, 0, 0],
        },
      ],
    });
    expect(moonBlocking.ok).toBe(true);
    if (!moonBlocking.ok) return;
    expect(moonBlocking.value.hidden.some(h => h.id === 'sun' && h.hiddenBehind === 'moon')).toBe(true);

    const clearCandidates = [0, 1, 2, 3, 4].map(k => ({
      id: `star-${k}`,
      address: { ...sun, address: `star:${k}` },
      positionAt: [AU * (k + 1), AU * 0.3 * k, 0] as const,
      radiusM: SUN_M,
    }));

    const totals: number[] = [];
    for (const maxStrong of [0, 1, 2, 8]) {
      const res = sourcesForPlace({
        observerPositionM: [0, 0, 0],
        moment: steps(1000),
        band: full,
        candidates: clearCandidates,
        diffuseBackgroundWm2: 0.05,
        maxStrong,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.strong.length).toBeLessThanOrEqual(maxStrong);
      totals.push(res.value.totalIrradianceWm2);
      if (maxStrong === 0) {
        expect(res.value.background.meanDirection?.[0]).toBeGreaterThan(0.9);
        expect(res.value.background.anisotropy).toBeGreaterThan(0.9);
      }
    }
    for (const tot of totals) expect(tot).toBeCloseTo(totals[0]!, 9);
    expect(totals[0]!).toBeGreaterThan(1350);
  });

  it('sees a moving source where it was when the light left', () => {
    const res = sourcesForPlace({
      observerPositionM: [0, 0, 0], moment: steps(1000), band: TWELVE_BANDS[5]!,
      candidates: [{ id: 'mover', address: sun, positionAt: t => [(100 + 0.1 * seconds(t)) * LIGHT_SPEED_M_S, 0, 0] }],
    });
    expect(res.ok && res.value.strong[0]!.lightDelayS).toBeCloseTo(900 / 11 + 100, 0);
  });

  it('delivers transient flares at retarded t_emit = t_obs - d/c and late echoes along longer reflector ways', () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    const dDirectM = 100 * LIGHT_SPEED_M_S;
    const reflPosM = [50 * LIGHT_SPEED_M_S, (50 * Math.sqrt(3)) * LIGHT_SPEED_M_S, 0] as const;
    const flareCandidate = {
      id: 'nova-flash',
      address: sun,
      positionAt: [dDirectM, 0, 0] as const,
      dated: { start: steps(0), peak: steps(5), end: steps(10) },
    };
    const dustSheet = {
      id: 'dust-echo-cloud',
      address: { kind: 'dust' as const, address: 'echo:dust', areaM2: 1e18, tauV: 1.5, heatingU: 1 },
      positionAt: reflPosM,
      crossSectionAreaM2: 1e18,
    };

    const askAt = (sec: number) =>
      sourcesForPlace({
        observerPositionM: [0, 0, 0],
        moment: steps(sec),
        band: vis.value,
        candidates: [flareCandidate],
        reflectors: [dustSheet],
      });

    const at50 = askAt(50);
    const at105 = askAt(105);
    const at205 = askAt(205);
    expect(at50.ok && at105.ok && at205.ok).toBe(true);
    if (!at50.ok || !at105.ok || !at205.ok) return;

    expect(at50.value.totalIrradianceWm2).toBe(0);

    expect(at105.value.strong).toHaveLength(1);
    expect(at105.value.strong[0]!.id).toBe('nova-flash');
    expect(at105.value.strong[0]!.isEcho).toBe(false);
    expect(at105.value.strong[0]!.lightDelayS).toBeCloseTo(100, 3);

    expect(at205.value.strong).toHaveLength(1);
    const echo = at205.value.strong[0]!;
    expect(echo.isEcho).toBe(true);
    expect(echo.echoOf).toBe('nova-flash');
    expect(echo.viaReflector).toBe('dust-echo-cloud');
    expect(echo.lightDelayS).toBeCloseTo(200, 2);
    expect(echo.extraEchoDelayS).toBeCloseTo(100, 2);
    expect(echo.direction[1]).toBeGreaterThan(0.8);
  });
});
