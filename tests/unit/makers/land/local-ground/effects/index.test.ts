import { valueOf } from '../../../../names/value';
import { expect, it } from 'vitest';
import { EFFECTS, MILD, devil, inAir, movesSnow } from '../../../../../../src/makers/land/local-ground/effects/index';
import { keptOf } from '../../../../../../src/makers/land/local-ground/kept';

it('gives nothing where its means are missing', () => {
  const all: Record<string, string[]> = { spindrift: ['damp', 'spindrift'], sparkle: ['damp'], halo: ['damp', 'crystals'], pillar: ['damp', 'crystals'], 'wet-tor': ['damp'], 'canyon-dawn': [], 'canyon-dusk': [], cloudlets: ['sheet'], 'river-glint': [], 'moon-ring': ['damp', 'sheet'], 'canyon-moon': [], pollen: ['damp'], fireflies: ['damp'], 'wood-mist': ['damp'], mirage: [], aurora: ['damp'], 'aurora-breakup': ['damp'], 'aurora-quiet': ['damp'], 'aurora-corona': ['damp'], 'aurora-ribbon': ['damp'], 'aurora-plane': [], 'aurora-orbit': [] };
  for (const [name, e] of Object.entries(EFFECTS)) { const { eye, look } = valueOf(keptOf(e.on)); expect(inAir(e, eye, look).map(b => b.law), name).toEqual(all[name] ?? [name.replace('-', ' ')]); expect(inAir({ ...e, sheet: undefined, state: { ...MILD, haze: 0 } }, eye, look), name).toEqual([]); }
  expect(devil({ ...EFFECTS.devil!.state, wind: 9 })).toBe(0); expect(devil({ ...EFFECTS.devil!.state, rh: 0.6 })).toBe(0); expect(movesSnow({ ...MILD, snowAge: 1000 })).toBeGreaterThan(movesSnow(MILD));
});
