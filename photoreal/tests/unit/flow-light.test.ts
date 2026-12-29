// The light of a stored flow: packets, points, bands (volume/flow.ts, spectra.ts).
import { beforeAll, describe, expect, it } from 'vitest';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, Word, metaArchetype } from '../../src/photometric/generated/abi';
import { lineFilterWeight } from '../../src/photometric/physics/gas/lines';
import { FLOW_SPECTRA } from '../../src/photometric/physics/gas/flow-spectra';
import { bandRedshift, flowLineRows } from '../../src/photometric/spectra';
import { FLOW_SLOTS, flowPackets, flowPoint, placeFlow, type FlowHead, type FlowPiece } from '../../src/photometric/volume/flow';
import { defaultSessionState } from '../../src/session/renderer-session';
import { loadPiece, spec } from './flow-fixture';

let piece: FlowPiece, head: FlowHead;
beforeAll(async () => { piece = await loadPiece(); head = piece.head; });

describe('the light', () => {
  const packets = () => { const out = new Float32Array(FLOW_SLOTS * STRIDE), p = placeFlow(spec, head, 4); flowPackets(p, head, out, 0); return { out, p, u: new Uint32Array(out.buffer) }; };
  const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
  it('is the same in the volume packets and in the string of points, line by line', () => {
    const { out, p, u } = packets(), sum = [[0, 0, 0], [0, 0, 0]], centre = [0, 0, 0];
    let points = 0;
    for (let k = 0; k < FLOW_SLOTS - 1; k++) {
      const o = k * STRIDE, amp = Math.log1p(Math.exp(out[o + Word.log_amp]!)), s = [half(u[o + Word.spec01]! & 65535), half(u[o + Word.spec01]! >>> 16), half(u[o + Word.spec23]! & 65535)];
      const star = metaArchetype(u[o + Word.meta]!) === SplatArchetype.POINT_STAR;
      expect(star).toBe(k >= 3);
      s.forEach((v, i) => { sum[Number(star)]![i]! += amp * v; });
      if (star) { points += amp; for (let i = 0; i < 3; i++) centre[i]! += amp * (out[o + Word.pos + i]! + out[o + Word.quat + i]! - p.centre[i]!); }
    }
    // Last, the star: a point in the engine's own stellar spectra, not a line packet.
    const last = (FLOW_SLOTS - 1) * STRIDE;
    expect([metaArchetype(u[last + Word.meta]!), u[last + Word.meta]! >>> 23 & 7]).toEqual([SplatArchetype.POINT_STAR, 0]);
    expect(Math.log1p(Math.exp(out[last + Word.log_amp]!))).toBeCloseTo(1.5e-7, 12);
    for (let i = 0; i < 3; i++) {
      expect(sum[0]![i]! / (p.lum * head.lines[i]!)).toBeCloseTo(1, 3);
      expect(sum[1]![i]! / sum[0]![i]!).toBeCloseTo(1, 3);
    }
    // The points carry the light's own centre.
    let light = 0; const mean = [0, 0, 0], l = 3, [nx, ny, nz] = head.dims.map(n => n >> l) as [number, number, number];
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) for (let c = 0; c < 3; c++) {
      const v = piece.levels[l]![4 * ((z * ny + y) * nx + x) + c]!;
      if (!v) continue;
      const w = 10 ** ((v / 255 - 1) * head.decades) * head.share[c]! * head.lines[c]!;
      light += w; [x, y, z].forEach((q, i) => { mean[i]! += w * (q + .5) * 8; });
    }
    const world = flowPoint(p, head.star, mean.map(m => m / light));
    for (let i = 0; i < 3; i++) expect(Math.abs(centre[i]! / points - (world[i]! - p.centre[i]!)) / p.cell).toBeLessThan(6);
  });
  it('enters each filter as an independent calculation of the line flux says', () => {
    const { obs } = defaultSessionState(256, 256), o = { ...obs, presentMode: 2 as const, surveyPreset: 'custom_bands' as const, bandIds: ['sdss.r', 'sdss.g', 'hst.acs.f658n'] as [string, string, string], distanceMpc: 10, redshiftZ: 0.002 };
    const rows = flowLineRows(o), z = bandRedshift(o);
    // 1e6 L_sun at 10 Mpc in nMgy (3.631e-29 erg/s/cm2/Hz); the (1+z) is the engine's own flux scale.
    const flux = 1e6 * 3.828e33 / (4 * Math.PI * (10 * 3.0856776e24) ** 2) * (1 + o.redshiftZ);
    o.bandIds.forEach((id, c) => FLOW_SPECTRA.shock.forEach((lines, k) => {
      const want = lines.reduce((s, [um, share]) => s + share * flux * um * 1e-4 / 2.99792458e10 * lineFilterWeight(id, um, z), 0) / 3.631e-29;
      if (want > 0) expect(rows[4 * k + c]! / want, `${id} group ${k}`).toBeCloseTo(1, 2); else expect(rows[4 * k + c]).toBe(0);
    }));
    expect(rows[4 * 2 + 1]!).toBeGreaterThan(20 * rows[4 * 2 + 0]!); // [O III] is green light
    expect(rows[4 * 0 + 2]!).toBeGreaterThan(rows[4 * 1 + 2]!);      // the H-alpha filter sees H-alpha
  });
  it('fills every table the display uses, film and custom wavelengths too', () => {
    const { obs } = defaultSessionState(256, 256);
    for (const patch of [{}, { filmDevice: 'portra' }, { surveyPreset: 'custom_lambda', bandWavelengthsUm: [.66, .5, 1.64] }] as object[]) {
      const rows = flowLineRows({ ...obs, ...patch } as typeof obs);
      expect(rows.every(Number.isFinite)).toBe(true);
      expect(Math.max(...rows.slice(0, 12))).toBeGreaterThan(0);
    }
    const tap = flowLineRows(obs, true);
    expect([tap[0]! > 0, tap[1]! > 0, tap[2]! > 0, tap[4], tap[8]]).toEqual([true, true, true, 0, 0]);
  });
});

