import { describe, expect, it } from 'vitest';
import { eyeAt, lidDuringBlink } from '../../../../../../src/engine/render/camera/lens/eye/motion';
import { LASH_PIECES, lashPieces } from '../../../../../../src/engine/render/camera/lens/eye/lashes';
import { lidCurve } from '../../../../../../src/engine/render/camera/lens/eye/margins';
import { CALM_EYE, humanEye, NO_WAVE_ERROR, PUPILS, type EyeRecord, type EyeState } from '../../../../../../src/engine/render/camera/lens/eye/record';
import type { GpuBrightSource } from '../../../../../../src/engine/render/camera/picture-layout';
import { EyeSight } from '../../../../../../src/engine/render/camera/lens/eye/sight.gpu';
import { lidLight } from '../../../../../../src/engine/render/camera/lens/eye/skin';
import { escaped } from '../../../../../../src/core/physics/light/within/walk';
import { throughSkin } from '../../../../../../src/core/physics/matter/substances/living';
import { chromaticDefocusD, eyeColours, glarePerSr, pupilDiameterMm } from '../../../../../../src/engine/render/camera/lens/eye/vision';
import { cameraVerb } from '../../../../../../src/engine/render/camera/verb';
import { rec709Luma } from '../../../../../../src/core/physics/light/srgb.twin';
import { nativeDevice } from './native-device';

const SIZE = 128, PIXEL_RAD = 0.004;

function look(eye: EyeRecord, state: Partial<EyeState>, sky: number, lamps: readonly GpuBrightSource[] = [], adaptingCdM2 = 10) {
  const native = nativeDevice(2), sight = new EyeSight(native.device), words = new Float32Array(SIZE * SIZE * 4).fill(sky);
  for (const { xPx, yPx, fluxRgb } of lamps) if (xPx < SIZE && yPx >= 0) fluxRgb.forEach((v, c) => { words[(yPx * SIZE + xPx) * 4 + c]! += v; });
  const [plane, out] = [0, 1].map(() => native.device.createBuffer({ size: words.byteLength, usage: 0 }));
  native.write(plane!, words);
  const encode = () => native.run(encoder => sight.encode(encoder, eye, { ...CALM_EYE, ...state }, {
    plane: { buffer: plane!, width: SIZE, height: SIZE, stride: SIZE }, pixelRad: PIXEL_RAD, sources: lamps, meanRgb: [sky, sky, sky], adaptingCdM2,
  }, out!));
  encode();
  const first = native.dispatched.length;
  for (let frame = 0; sight.waiting > 0 && frame < 40; frame++) encode();
  const seen = native.read(out!);
  return { at: (x: number, y: number) => [...seen.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3)] as [number, number, number], first, made: (entry: string) => native.dispatched.filter(one => one === entry).length, again: () => { const before = native.dispatched.length; encode(); return native.dispatched.length - before; } };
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
    expect(lashes).toBeGreaterThan(70);
    expect(lashes).toBeLessThan(115);
    const lowest = Math.min(...upper.filter(piece => Math.abs(piece.at[0]) < 2).map(piece => piece.at[1]));
    expect(lowest).toBeGreaterThan(3.8 - 1.8 * 1.25 - 0.1);
    expect(lowest).toBeLessThan(3.8 - 1.8 * 0.9);
    for (let i = 0; i < upper.length; i += LASH_PIECES) {
      expect(upper[i]!.radiiMm[0]).toBeGreaterThan(upper[i + LASH_PIECES - 1]!.radiiMm[1] * 3);
    }
  });

  it('moves lids by the clock only when blinking is on', () => {
    const eye = humanEye(5), opened = (blinks: boolean) => Array.from({ length: 400 }, (_, i) => eyeAt(eye, { ...CALM_EYE, blinks, momentS: i * 0.05 }).shut);
    expect(Math.max(...opened(false))).toBe(0);
    expect(Math.max(...opened(true))).toBeGreaterThan(0.6);
    const upperMm = (state: Partial<EyeState>) => lidCurve(eye.lids, 0, { ...CALM_EYE, ...state }).heightMm;
    expect(upperMm({ gazeUpDeg: 25 })).toBeLessThan(upperMm({}));
    for (const squint of [0, 0.78]) expect(upperMm({ squint, shut: 1 })).toBeCloseTo(-lidCurve(eye.lids, 1, { ...CALM_EYE, squint, shut: 1 }).heightMm, 9);
  });

  it('darkens softly from above as it squints and glows red when shut in the sun', () => {
    const open = look(humanEye(19), {}, 1000, [], 1000), half = look(humanEye(19), { squint: 0.9 }, 1000, [], 1000);
    const column = Array.from({ length: 8 }, (_, i) => half.at(64, 2 + i * 9)[1] / open.at(64, 2 + i * 9)[1]);
    expect(column[0]!).toBeLessThan(0.6);
    expect(column[7]!).toBeGreaterThan(column[0]! + 0.15);
    for (let i = 1; i < column.length; i++) expect(column[i]! - column[i - 1]!).toBeLessThan(0.3);
    const shut = look(humanEye(19), { shut: 1 }, 1000, [{ xPx: 64, yPx: -40, depthM: Infinity, fluxRgb: [1e5, 1e5, 1e5].map(lux => lux / PIXEL_RAD ** 2) as [number, number, number] }], 1000);
    const [red, green, blue] = shut.at(64, 64);
    expect(red).toBeGreaterThan(1000);
    expect(red / green).toBeGreaterThan(4);
    expect(red / blue).toBeGreaterThan(8);
    expect(shut.at(64, 4)[1] / shut.at(64, 124)[1]).toBeGreaterThan(1.02);
    expect(shut.first).toBeLessThan(5);
  }, 300000);

  it('takes the colour of a lid from its blood and pigment', () => {
    const human = humanEye().skin, green = throughSkin(human, 0.55, 2, 20000), redLight = throughSkin(human, 0.63, 2, 20000);
    if (!green.ok || !redLight.ok) throw new Error('the walk ended early');
    // source: Bierman, Figueiro & Rea (2011): mean lid 9 % at 630 nm, .5 % at 550 nm, spread between people a factor of ten
    expect(escaped(green.value.rear)).toBeGreaterThan(0.002);
    expect(escaped(green.value.rear)).toBeLessThan(0.012);
    expect(escaped(redLight.value.rear)).toBeLessThan(0.3);
    const pale = lidLight({ ...human, melanosomes: 0.02 }, 2), dark = lidLight({ ...human, melanosomes: 0.3 }, 2);
    expect(dark.sentBack[1]).toBeLessThan(pale.sentBack[1] * 0.5);
    expect(dark.through[1]).toBeLessThan(pale.through[1]);
    expect(pale.sentBack[0]).toBeGreaterThan(pale.sentBack[2]);
  });

  it('gives two lamps their own streaks and takes each from the picture once', () => {
    const lamp = (xPx: number, yPx: number) => ({ xPx, yPx, depthM: 100, fluxRgb: [1, 1, 1].map(v => v / PIXEL_RAD ** 2) as [number, number, number] });
    const low = lamp(24, 100), high = lamp(104, 34), both = look({ ...humanEye(19), scatter: 0 }, { squint: 0.8 }, 0, [low, high], 0.05);
    const across = (one: { xPx: number; yPx: number }, side: 1 | -1) => { const row = Array.from({ length: 17 }, (_, i) => both.at(one.xPx + i - 8, one.yPx + side * 20)[1]), sum = row.reduce((a, b) => a + b, 0); return row.map(v => v / sum); };
    const unlike = ([1, -1] as const).map(side => across(low, side).reduce((sum, v, i) => sum + Math.abs(v - across(high, side)[i]!), 0));
    expect(both.made('far_streaks')).toBe(4);
    expect(Math.max(...unlike)).toBeGreaterThan(0.05);
    let kept = 0;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) kept += both.at(x, y)[1] * PIXEL_RAD ** 2;
    expect(kept).toBeLessThan(2);
  }, 600000);

  it('spreads a lamp as the CIE glare function says, without colour, and keeps the light', () => {
    const lux = 1, lamp = { xPx: 64, yPx: 64, depthM: 100, fluxRgb: [1, 1, 1].map(v => (v * lux) / PIXEL_RAD ** 2) as [number, number, number] };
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
    const lamp = { xPx: 64, yPx: 64, depthM: 100, fluxRgb: [1, 1, 1].map(v => v / PIXEL_RAD ** 2) as [number, number, number] };
    const lashless = { ...humanEye(19), lids: humanEye().lids.map(({ lashes: _, ...lid }) => lid) }, squint = look(lashless, { squint: 0.8 }, 0, [lamp], 0.05);
    const up = squint.at(64, 60)[1], side = squint.at(60, 64)[1];
    expect(up).toBeGreaterThan(side * 1.2);
    const open = look(humanEye(19), {}, 0, [lamp], 100);
    expect(open.at(64, 40)[1]).toBeLessThan(open.at(40, 64)[1] * 1.5);
    const creature = look({ ...humanEye(3), lids: [], pupil: PUPILS['horizontal-slit'], pupilMm: 8, facets: { apartDeg: 2, acceptDeg: 2 } }, {}, 0, [lamp]);
    expect(creature.at(64, 64)[1]).toBeGreaterThan(creature.at(90, 64)[1]);
    expect(creature.at(100, 30)).toEqual(creature.at(101, 30));
  }, 300000);

  it('sees a point through an open pupil as Airy says, and shows the opening that it used', () => {
    const native = nativeDevice(2), sight = new EyeSight(native.device), size = 64, stepRad = 0.0004 / 16, pupilMm = 4;
    const [plane, out, map] = [size * size, size * size, 96 * 48].map(cells => native.device.createBuffer({ size: cells * 16, usage: 0 }));
    const eye = { ...humanEye(), pupilMm, waveUm: NO_WAVE_ERROR, lids: [], scatter: 0 };
    const look = () => native.run(encoder => sight.encode(encoder, eye, CALM_EYE, { plane: { buffer: plane!, width: size, height: size, stride: size }, pixelRad: stepRad, meanRgb: [0, 0, 0], adaptingCdM2: 1, sources: [{ xPx: 32, yPx: 32, depthM: Infinity, fluxRgb: [stepRad ** -2, stepRad ** -2, stepRad ** -2] }] }, out!));
    look();
    for (let frame = 0; sight.waiting > 0 && frame < 30; frame++) look();
    native.run(encoder => { expect(sight.encodeOpening(encoder, eye, [96, 48], map!)).toBe(true); });
    const { colours } = eyeColours(), areaMm2 = Math.PI * (pupilMm / 2) ** 2, seen = native.read(out!), green = (x: number) => rec709Luma([...seen.slice((32 * size + x) * 4, (32 * size + x) * 4 + 3)] as [number, number, number]);
    // source: Airy: area / wavelength^2 for each steradian in the middle, dark at 1.22 wavelength / diameter: 1.677e-4 rad for 550 nm
    const highest = colours.reduce((sum, { wavelengthNm, xyz }) => sum + (xyz[1] * areaMm2) / (wavelengthNm * 1e-6) ** 2, 0);
    expect(green(32) / highest).toBeGreaterThan(0.95);
    expect(green(32) / highest).toBeLessThan(1.05);
    const row = Array.from({ length: 12 }, (_, i) => green(32 + i)), dark = row.findIndex((v, i) => i > 0 && v < row[i - 1]! && v <= row[i + 1]!);
    expect(dark * stepRad).toBeGreaterThan(1.677e-4 - stepRad);
    expect(dark * stepRad).toBeLessThan(1.677e-4 + stepRad);
    const drawn = native.read(map!), passed = Array.from({ length: 48 * 96 }, (_, i) => (i % 96 < 48 ? drawn[i * 4]! / 0.28 : 0)).reduce((sum, v) => sum + v, 0) * (8.8 / 48) ** 2;
    expect(passed / areaMm2).toBeCloseTo(1, 1);
  }, 300000);

  it('answers the eye verbs', async () => {
    for (const args of [['inspect', '0.02'], ['squint', '0.6'], ['blink', 'on'], ['gaze', '20'], ['age', '75', '1.0'], ['lashes', 'off'], ['pupil', '5.5', 'vertical-slit'], ['adapt', '12000', '0.01', '20']]) {
      expect((await cameraVerb({ args: ['eye', ...args], seed: 5 })).ok, args.join(' ')).toBe(true);
    }
    const view = await cameraVerb({ args: ['eye', 'pupil-view', '0.02'], seed: 5 });
    expect(view.ok && (view.value as { lids: { outlineMm: unknown[]; lashes: number }[] }).lids.map(lid => lid.outlineMm.length)).toEqual([33, 33]);
    expect((await cameraVerb({ args: ['eye', 'squint', '3'], seed: 5 })).ok).toBe(false);
    expect((await cameraVerb({ args: ['eye', 'pupil', '5', 'cat'], seed: 5 })).ok).toBe(false);
  });
});
