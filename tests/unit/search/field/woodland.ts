import { FieldSource } from '../../../../src/search/field/site';

// source: seed 1, catalogueSample().field.ring around the centre. UnS 27M W14-6012S-A1-V has seasons, woods, two neighbours and a belt.
export function woodland() {
  return new FieldSource(1).host({
    galaxy: { level: 10, cell: [35, -9, -16], path: [0] },
    star: [9, 0, 1, 1, 69], ticks: '0', body: 'A1', region: '22.0.2', belt: 'A~1',
  });
}
