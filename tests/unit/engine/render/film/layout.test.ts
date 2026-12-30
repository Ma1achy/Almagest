import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FILM_CFG_ROWS, FILM_SLOT, INSTANT_CFG_ROWS, INSTANT_SLOT, slotOffset } from '../../../../../src/engine/render/film/layout';
import { filmParameters } from '../../../../../src/engine/render/film/parameters';
import { presetDocuments, type FilmId } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';

function wgslFilesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...wgslFilesUnder(full));
    else if (entry.name.endsWith('.wgsl')) out.push(full);
  }
  return out;
}

describe('film uniform layout parity with WGSL shaders and coating-driven ghost optics', () => {
  it('covers every literal cfg[N] and ip[N] slot referenced by film WGSL shaders', () => {
    const filmDir = resolve(process.cwd(), 'src/engine/render/film');
    const filmSlots = new Set<number>([
      ...Object.values(FILM_SLOT),
      FILM_SLOT.hdCurveStart + 1,
      FILM_SLOT.reciprocityTableStart + 1,
      FILM_SLOT.halationFlatStart + 1,
      FILM_SLOT.halationFlatStart + 2,
    ]);
    const instantSlots = new Set<number>(Object.values(INSTANT_SLOT));

    for (const file of wgslFilesUnder(filmDir)) {
      const code = readFileSync(file, 'utf8');
      for (const match of code.matchAll(/\bcfg\[(\d+)u?(?:\b|\+)/g)) {
        const idx = Number(match[1]);
        expect(idx, `${file} cfg[${idx}]`).toBeLessThan(FILM_CFG_ROWS);
        expect(filmSlots.has(idx), `${file} cfg[${idx}] missing from FILM_SLOT`).toBe(true);
      }
      for (const match of code.matchAll(/\bip\[(\d+)u?(?:\b|\+)/g)) {
        const idx = Number(match[1]);
        expect(idx, `${file} ip[${idx}]`).toBeLessThan(INSTANT_CFG_ROWS);
        expect(instantSlots.has(idx), `${file} ip[${idx}] missing from INSTANT_SLOT`).toBe(true);
      }
    }
  });

  it('allows explicit lens ghost optics overrides independent of focal length', () => {
    const custom = filmParameters({
      id: 'portra',
      focalMm: 85,
      ghostOptics: { doubleGaussPupil: false, ghostTint: [0.9, 0.5, 0.7], raySlope: -1.1, rayInterceptUm: 800 },
      cdPerUnit: 1,
      skyCd: 0,
      seconds: 1 / 60,
      fNumber: 2,
      automatic: false,
      tracking: false,
      crop: 1,
      frame: 1,
    }, 320, 240);
    expect(custom[slotOffset(FILM_SLOT.baseOptics, 3)]).toBe(0);
    expect(custom[slotOffset(FILM_SLOT.ghostColourAndAim, 0)]).toBeCloseTo(0.9, 5);
    expect(custom[slotOffset(FILM_SLOT.ghostColourAndAim, 1)]).toBeCloseTo(0.5, 5);
    expect(custom[slotOffset(FILM_SLOT.ghostColourAndAim, 2)]).toBeCloseTo(0.7, 5);
    expect(custom[slotOffset(FILM_SLOT.ghostRay, 0)]).toBeCloseTo(-1.1, 5);
    expect(custom[slotOffset(FILM_SLOT.ghostRay, 1)]).toBeCloseTo(800, 3);
  });

  it('never writes negative or NaN scanBalance gains on false-colour reversal stocks', () => {
    for (const doc of presetDocuments) {
      const data = filmParameters({
        id: doc.id as FilmId,
        cdPerUnit: 1,
        skyCd: 0,
        seconds: 1 / 60,
        fNumber: 8,
        unlockOptics: true,
        automatic: false,
        tracking: false,
        crop: 1,
        frame: 1,
      }, 64, 64);
      const base = slotOffset(FILM_SLOT.scanBalance);
      for (let c = 0; c < 4; c++) {
        const val = data[base + c]!;
        expect(Number.isFinite(val), `${doc.id} scanBalance[${c}] finite`).toBe(true);
        expect(val, `${doc.id} scanBalance[${c}] >= 0`).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
