import { expect, it } from 'vitest';
import { cover } from '../../../../src/app/measure/timeline.dev';

it('covers: union, overlap, gaps, and what ran alone', () => expect(cover([{ begin: 0, end: 4 }, { begin: 3, end: 6 }, { begin: 8, end: 9 }])).toEqual({ span: 9, covered: 7, overlap: 1, gap: 2, alone: [3, 2, 1] }));
