import { dryFor, type Dry } from '../marks/dry';
import { share } from '../marks/hatch';
import { MODES, type Mode, type ModeId } from '../marks/paper';
import { DOTS, areaFor, coverOf, dotted } from '../marks/tone';

export interface HatchLaw { readonly ways: number; readonly halfLengthPx: number; readonly halfWidthPx: number }
export interface InkLaw { readonly spacingPx: number; readonly alpha: number; readonly ownColour: number; readonly knee: readonly [number, number]; readonly edges: number }
export interface Look {
  readonly paper: Mode;
  readonly ink: InkLaw;
  readonly hatch: HatchLaw;
  readonly washes: number;
  readonly dry?: Dry;
}

const PEN: Omit<Look, 'paper' | 'dry'> = { ink: { spacingPx: 5, alpha: 1, ownColour: 0, knee: DOTS.ink, edges: 1 }, hatch: { ways: 2, halfLengthPx: 1.2, halfWidthPx: .9 }, washes: 0 };
const CHALK: Omit<Look, 'paper' | 'dry'> = { ink: { spacingPx: 8, alpha: .9, ownColour: 0, knee: DOTS.dry, edges: .5 }, hatch: { ways: 2, halfLengthPx: 2, halfWidthPx: 1.3 }, washes: 0 };
const WATER: Omit<Look, 'paper' | 'dry'> = { ink: { spacingPx: 12, alpha: .3, ownColour: 1, knee: DOTS.ink, edges: .7 }, hatch: { ways: 1, halfLengthPx: 0, halfWidthPx: 2.4 }, washes: MODES.watercolour.washes };
const PAINT: Omit<Look, 'paper' | 'dry'> = { ink: { spacingPx: 14, alpha: .85, ownColour: 1, knee: DOTS.ink, edges: 0 }, hatch: { ways: 2, halfLengthPx: 2.8, halfWidthPx: 1.6 }, washes: 4 };

const KINDS: Record<ModeId, Omit<Look, 'paper' | 'dry'>> = {
  ink: PEN, 'white-ink': PEN, observer: PEN, chalk: CHALK, pencil: CHALK, graphite: CHALK, watercolour: WATER, wash: WATER, oil: PAINT,
};

export const lookOf = (mode: ModeId): Look => ({ paper: MODES[mode], ...KINDS[mode], dry: dryFor(mode) });

export const TONES = 64, WAYS = 4;

export function shares(look: Look): Float32Array<ArrayBuffer> {
  const out = new Float32Array(WAYS * TONES), { ways, halfLengthPx: a, halfWidthPx: b } = look.hatch;
  const markPx = Math.PI * b * b + 4 * a * b, placePx = look.ink.spacingPx ** 2;
  for (let i = 0; i < TONES; i++) {
    const area = areaFor(dotted(coverOf(i / (TONES - 1), true), look.ink.knee));
    for (let w = 0; w < ways; w++) out[WAYS * i + w] = Math.min(1, share(area, w, ways) * placePx / markPx);
  }
  return out;
}
