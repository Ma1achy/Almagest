import { expect, it } from 'vitest';
import { cropCalendar, cropStage, type CropRecipe } from '../../../../../src/makers/built/farmland/season';

const recipe: CropRecipe = { speciesId: 'test-grain', food: 'grain', leastFertility: 0.4, workAboveC: 4, sowAboveC: 10,
  frostBelowC: 0, growthAboveC: 8, greenAtKDays: 45, ripeAtKDays: 180, cutAtKDays: 270, leaveStubbleS: 100 };
const months = [
  { warmthC: -5, growthKDays: 0 }, { warmthC: 5, growthKDays: 0 }, { warmthC: 12, growthKDays: 90 },
  { warmthC: 18, growthKDays: 180 }, { warmthC: 20, growthKDays: 240 }, { warmthC: 2, growthKDays: 0 },
];

it('dates soil work, sowing, emergence, ripening and cutting from the cultivar and the local thermal year', () => {
  const reading = cropCalendar(recipe, months, 600, 0.7, 'field');
  expect(reading).toMatchObject({ ok: true, value: { workMonth: 1, sowMonth: 2, greenMonth: 2.5, ripeMonth: 3.5, cutMonth: 4, bareMonth: 5 } });
  if (!reading.ok) return;
  expect([0, 1, 2, 3, 3.75, 4.5, 5.5].map(month => cropStage(reading.value, month / months.length)))
    .toEqual(['bare', 'ploughed', 'sown', 'green', 'ripe', 'cut', 'bare']);
});

it('leaves an unsuitable or frost-struck field without a crop calendar', () => {
  const frost = months.map((month, i) => i === 3 ? { ...month, warmthC: -3 } : month);
  for (const result of [cropCalendar(recipe, frost, 600, 0.7, 'field'), cropCalendar(recipe, months, 600, 0.1, 'field')]) {
    expect(result).toMatchObject({ ok: false, error: { kind: 'nothing-there', address: 'field' } });
  }
});
