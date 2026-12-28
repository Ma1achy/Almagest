import { describe, expect, it } from 'vitest';
import { lineFilterWeight } from '../../../../../../../../src/core/physics/light/gas/recombination';
import { FLOW_SPECTRA } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/spectra';
import { bandRedshift } from '../../../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { flowLineRows } from '../../../../../../../../src/makers/cosmos/galaxy/spectrum/emission/lines';
import { scenarioState } from '../../../../../../engine/run/config/scenario-state';

describe('the light', () => {
  it('enters each filter as an independent calculation of the line flux says', () => {
    const { obs } = scenarioState(256, 256),
      o = { ...obs, presentMode: 2 as const, surveyPreset: 'custom_bands' as const, bandIds: ['sdss.r', 'sdss.g', 'hst.acs.f658n'] as [string, string, string], distanceMpc: 10, redshiftZ: 0.002 };
    const rows = flowLineRows(o), z = bandRedshift(o);
    // source: Engine flux scale (1+z) for 1e6 solar luminosities at 10 Mpc, 1 nMgy = 3.631e-29 erg/s/cm²/Hz.
    const flux = 1e6 * 3.828e33 / (4 * Math.PI * (10 * 3.0856776e24) ** 2) * (1 + o.redshiftZ);
    o.bandIds.forEach((id, c) => FLOW_SPECTRA.shock.forEach((lines, k) => {
      const want = lines.reduce((s, [um, share]) => s + share * flux * um * 1e-4 / 2.99792458e10 * lineFilterWeight(id, um, z), 0) / 3.631e-29;
      if (want > 0) expect(rows[4 * k + c]! / want, `${id} group ${k}`).toBeCloseTo(1, 2); else expect(rows[4 * k + c]).toBe(0);
    }));
    expect(rows[4 * 2 + 1]!).toBeGreaterThan(20 * rows[4 * 2 + 0]!);
    expect(rows[4 * 0 + 2]!).toBeGreaterThan(rows[4 * 1 + 2]!);
  });
  it('fills every table the display uses, film and custom wavelengths too', () => {
    const { obs } = scenarioState(256, 256);
    for (const patch of [{}, { filmDevice: 'portra' }, { surveyPreset: 'custom_lambda', bandWavelengthsUm: [.66, .5, 1.64] }] as object[]) {
      const rows = flowLineRows({ ...obs, ...patch } as typeof obs);
      expect(rows.every(Number.isFinite)).toBe(true);
      expect(Math.max(...rows.slice(0, 12))).toBeGreaterThan(0);
    }
    const tap = flowLineRows(obs, true);
    expect([tap[0]! > 0, tap[1]! > 0, tap[2]! > 0, tap[4], tap[8]]).toEqual([true, true, true, 0, 0]);
  });
});
