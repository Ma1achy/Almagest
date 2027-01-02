import { expect, it } from 'vitest';
import { SHEETS } from '../../../../src/engine/render/matter/panels.dev';
import { packMaterial } from '../../../../src/engine/render/matter/row';
import { listed } from '../../../../src/makers/shared/sound/events';
import { heard, RATE } from '../../engine/sound/ask';
import { specimenSheet } from './specimens';

it('keeps every test specimen, including the last seed in each group', () => {
  const sheet = specimenSheet();
  expect(sheet.panels).toHaveLength(48);
  expect(new Set(sheet.panels.map(p => packMaterial(p.row).join())).size).toBe(48);
  expect(specimenSheet()).toEqual(sheet);
});

it('strikes the exact plate shown on the reference sheet', async () => {
  const plate = SHEETS.side!.panels.find(panel => panel.label === 'granite')!.row;
  const seed = plate.seed;
  const events = listed([{ at: 0n, kind: 'strike', energyOverMean: 1, seed }]);
  const samples = heard('stone-knock', { stuffs: { plate, hammer: 'steel' }, events, seed });
  expect(samples.every(Number.isFinite)).toBe(true);
  expect(samples.some(sample => sample !== 0)).toBe(true);
  const { wavOf } = await import('../../../../src/makers/shared/sound/wav.dev');
  const wave = wavOf([samples], RATE);
  expect(wave.fullScalePa).toBeGreaterThan(0);
});
