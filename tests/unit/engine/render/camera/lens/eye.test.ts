import { describe, expect, it } from 'vitest';
import { eyeAt, lidDuringBlink } from '../../../../../../src/engine/render/camera/lens/eye/motion';
import { LASH_PIECES, lashPieces } from '../../../../../../src/engine/render/camera/lens/eye/lashes';
import { lidHeightMm } from '../../../../../../src/engine/render/camera/lens/eye/margins';
import { CALM_EYE, humanEye, PUPILS, type EyeRecord, type EyeState } from '../../../../../../src/engine/render/camera/lens/eye/record';
import { EyeSight, type EyeLamp } from '../../../../../../src/engine/render/camera/lens/eye/sight.gpu';
import { lightThroughLid } from '../../../../../../src/engine/render/camera/lens/eye/skin';
import { chromaticDefocusD, glarePerSr, pupilDiameterMm } from '../../../../../../src/engine/render/camera/lens/eye/vision';
import { cameraVerb } from '../../../../../../src/engine/render/camera/verb';
import { nativeDevice } from './native-device';

const SKIN = { index: 1.4, scatterPerM: [1090, 1590, 1790], lossPerM: [41, 435, 415] } as const;
const SIZE = 128, PIXEL_RAD = 0.004;

function look(eye: EyeRecord, state: Partial<EyeState>, sky: number, lamps: readonly EyeLamp[] = [], adaptingCdM2 = 10) {
  const native = nativeDevice(2), sight = new EyeSight(native.device, SKIN), words = new Float32Array(SIZE * SIZE * 4).fill(sky);
  for (const { xPx, yPx, fluxRgb } of lamps) if (xPx < SIZE && yPx >= 0) fluxRgb.forEach((v, c) => { words[(yPx * SIZE + xPx) * 4 + c]! += v; });
  const [plane, out] = [0, 1].map(() => native.device.createBuffer({ size: words.byteLength, usage: 0 }));
  native.write(plane!, words);
  const encode = () => native.run(encoder => sight.encode(encoder, eye, { ...CALM_EYE, ...state }, {
    plane: { buffer: plane!, width: SIZE, height: SIZE, stride: SIZE }, pixelRad: PIXEL_RAD, lamps, meanRgb: [sky, sky, sky], adaptingCdM2,
  }, out!));
  encode();
  const seen = native.read(out!), first = native.dispatched.length;
  return { at: (x: number, y: number) => [...seen.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3)] as [number, number, number], first, again: () => { encode(); return native.dispatched.length - first; } };
}

describe('the eye before its own picture', () => {
  it('keeps the published laws of pupil, colour error, glare and blink', () => {
    expect(Math.abs(chromaticDefocusD(590))).toBeLessThan(0.01);
    expect(pupilDiameterMm(3000, 20)).toBeLessThan(2.8);
    expect(pupilDiameterMm(0.01, 20)).toBeGreaterThan(6.8);
    // source: Vos & van den Berg (1999), CIE total glare at age 30, pigment .5
    expect(glarePerSr(1, 30, 0.5)).toBeCloseTo(15.32, 1);
    expect(glarePerSr(10, 30, 0.5)).toBeCloseTo(0.0692, 3);
    // source: Kwon et al. (2013): shut after 76 ms, 97 % open after some 299 ms
    expect(lidDuringBlink(0.076)).toBeCloseTo(1, 3);
    expect(lidDuringBlink(0.299)).toBeLessThan(0.03);
  });

  it('grows rooted, tapering lashes that stay on their lids and are the same for the same seed', () => {
    const eye = humanEye(5), pieces = lashPieces(eye, CALM_EYE), upper = pieces.filter(piece => piece.lid === 0);
    expect(lashPieces(humanEye(5), CALM_EYE)).toEqual(pieces);
    expect(lashPieces(humanEye(6), CALM_EYE)).not.toEqual(pieces);
    const lashes = new Set(upper.map(piece => piece.lash)).size;
    expect(lashes).toBeGreaterThan(90);
    expect(lashes).toBeLessThan(160);
    const lengths = [...new Set(upper.map(piece => piece.lash))].map(lash => upper.filter(piece => piece.lash === lash).reduce((sum, piece) => sum + piece.lengthMm, 0));
    const mean = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
    expect(mean).toBeGreaterThan(6.5);
    expect(mean).toBeLessThan(9);
    for (let i = 0; i < upper.length; i += LASH_PIECES) {
      expect(upper[i]!.radiusMm).toBeGreaterThan(upper[i + LASH_PIECES - 1]!.radiusMm * 2);
      expect(upper[i]!.at[1]).toBeGreaterThan(-2.5);
    }
  });

  it('moves lids by the clock only when blinking is on', () => {
    const eye = humanEye(5), opened = (blinks: boolean) => Array.from({ length: 400 }, (_, i) => eyeAt(eye, { ...CALM_EYE, blinks, momentS: i * 0.05 }).shut);
    expect(Math.max(...opened(false))).toBe(0);
    expect(Math.max(...opened(true))).toBeGreaterThan(0.6);
    const lid = eye.lids[0]!;
    expect(lidHeightMm(lid, { ...CALM_EYE, gazeUpDeg: 25 })).toBeLessThan(lidHeightMm(lid, CALM_EYE));
  });

  it('darkens softly from above as it squints and glows red when shut in the sun', () => {
    const open = look(humanEye(19), {}, 1000, [], 1000), half = look(humanEye(19), { squint: 0.7 }, 1000, [], 1000);
    const column = Array.from({ length: 8 }, (_, i) => half.at(64, 2 + i * 9)[1] / open.at(64, 2 + i * 9)[1]);
    expect(column[0]!).toBeLessThan(0.6);
    expect(column[7]!).toBeGreaterThan(0.8);
    for (let i = 1; i < column.length; i++) expect(column[i]! - column[i - 1]!).toBeLessThan(0.3);
    const shut = look(humanEye(19), { shut: 1 }, 1000, [{ xPx: 64, yPx: -40, fluxRgb: [1e5, 1e5, 1e5].map(lux => lux / PIXEL_RAD ** 2) as [number, number, number] }], 1000);
    const [red, green, blue] = shut.at(64, 64);
    expect(red).toBeGreaterThan(1000);
    expect(red / green).toBeGreaterThan(8);
    expect(red / blue).toBeGreaterThan(8);
    expect(shut.first).toBeLessThan(5);
    // source: Bierman, Figueiro & Rea (2011): mean lid 9 % at 630 nm, .5 % at 550 nm
    const [through, middle] = lightThroughLid(SKIN, 2);
    expect(through / middle).toBeGreaterThan(9);
    expect(through / middle).toBeLessThan(36);
  }, 300000);

  it('spreads a lamp as the CIE glare function says, without colour, and keeps the light', () => {
    const lux = 1, lamp = { xPx: 64, yPx: 64, fluxRgb: [1, 1, 1].map(v => (v * lux) / PIXEL_RAD ** 2) as [number, number, number] };
    const eye = { ...humanEye(19), lids: [], corona: 0 }, seen = look(eye, {}, 0, [lamp]);
    for (const px of [10, 20, 35, 45]) {
      const deg = (Math.atan(px * PIXEL_RAD) * 180) / Math.PI;
      for (const [x, y] of [[64 + px, 64], [64, 64 - px]] as const) {
        const light = seen.at(x, y);
        expect(light[1] / glarePerSr(deg, 28, 0.5), `${deg.toFixed(1)} deg`).toBeGreaterThan(0.9);
        expect(light[1] / glarePerSr(deg, 28, 0.5), `${deg.toFixed(1)} deg`).toBeLessThan(1.1);
        expect(Math.max(...light) / Math.min(...light)).toBeLessThan(1.06);
      }
    }
    let kept = 0;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) kept += seen.at(x, y)[1] * PIXEL_RAD ** 2;
    expect(kept).toBeGreaterThan(0.95);
    expect(kept).toBeLessThan(1.01);
    expect(seen.again()).toBeLessThan(80);
  }, 300000);

  it('throws streaks away from a lid that cuts the pupil, and any pupil shape goes through the same shaders', () => {
    const lamp = { xPx: 64, yPx: 64, fluxRgb: [1, 1, 1].map(v => v / PIXEL_RAD ** 2) as [number, number, number] };
    const squint = look(humanEye(19), { squint: 0.8 }, 0, [lamp], 0.05);
    const up = squint.at(64, 40)[1] + squint.at(63, 40)[1] + squint.at(65, 40)[1], side = squint.at(40, 64)[1] * 3;
    expect(up).toBeGreaterThan(side * 3);
    const open = look(humanEye(19), {}, 0, [lamp], 100);
    expect(open.at(64, 40)[1]).toBeLessThan(open.at(40, 64)[1] * 1.5);
    const creature = look({ ...humanEye(3), lids: [], pupil: PUPILS['horizontal-slit'], pupilMm: 8, facets: { apartDeg: 2, acceptDeg: 2 } }, {}, 0, [lamp]);
    expect(creature.at(64, 64)[1]).toBeGreaterThan(creature.at(90, 64)[1]);
    expect(creature.at(100, 30)).toEqual(creature.at(101, 30));
  }, 300000);

  it('answers the eye verbs', async () => {
    for (const args of [['inspect', '0.02'], ['squint', '0.6'], ['blink', 'on'], ['gaze', '20'], ['age', '75', '1.0'], ['lashes', 'off'], ['pupil', '5.5', 'vertical-slit']]) {
      expect((await cameraVerb({ args: ['eye', ...args], seed: 5 })).ok, args.join(' ')).toBe(true);
    }
    const view = await cameraVerb({ args: ['eye', 'pupil-view', '0.02'], seed: 5 });
    expect(view.ok && (view.value as { lids: { outlineMm: unknown[]; lashes: number }[] }).lids.map(lid => lid.outlineMm.length)).toEqual([33, 33]);
    expect((await cameraVerb({ args: ['eye', 'squint', '3'], seed: 5 })).ok).toBe(false);
    expect((await cameraVerb({ args: ['eye', 'pupil', '5', 'cat'], seed: 5 })).ok).toBe(false);
  });
});
