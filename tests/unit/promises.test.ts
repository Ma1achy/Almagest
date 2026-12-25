// The list of places where a promise may still fail unheard (tools/promises.mjs) only shrinks.
import { expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, without types
import { against } from '../../tools/promises.mjs';

const a = { file: 'a.ts', text: 'void one();' }, b = { file: 'b.ts', text: 'void two();' };
it('knows a place by its text, in whatever file', () => { expect(against([a, b], [b, { ...a, file: 'c.ts' }])).toEqual({ fresh: [], mended: [] }); });
it('names a new place, also a second one of the same text', () => { expect(against([a], [a, b, a])).toEqual({ fresh: [b, a], mended: [] }); });
it('names a mended one', () => { expect(against([a, b, a], [a])).toEqual({ fresh: [], mended: [b, a] }); });
